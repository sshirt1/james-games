// 🖍️ Color Corner: how a picture is kept, with no page code (test/engine.test.mjs).
// A picture is { p: <page, or 'blank'>, o: [everything that was done, in order] } on a paper of 800 × 800:
//   ['s', paint, width, brush, inside, points]   a line; inside: 1 = it stays in the shape it began in
//   ['e', width, inside, points]                 the eraser
//   ['f', paint, x, y]                           a color dropped in the shape of the page at (x, y)
//   ['a', paint, [points, …]]                    a color dropped on a blank page: the outline it filled, and any holes
// Points are packed into a string, about two letters a point, so pictures stay small in the database.
export const SIZE = 800, MAX_OPS = 3000, MAX_DATA = 120000, MAX_PICS = 40;
export const BRUSHES = ['pen', 'marker', 'crayon', 'spray', 'rainbow'];   // saved by number: only add at the end
export const WIDTHS = [6, 14, 32], ERASERS = [20, 40, 80];
const A = '()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}', MID = 41, AT = new Map([...A].map((c, i) => [c, i]));   // 83 letters, none that JSON has to escape
const LO = -50, HI = 850;
export function pack(p) {
  let s = '', x = 0, y = 0;
  for (let i = 0; i + 1 < p.length; i += 2) {
    const a = Math.max(LO, Math.min(HI, Math.round(p[i]))), b = Math.max(LO, Math.min(HI, Math.round(p[i + 1]))), dx = a - x, dy = b - y;
    if (i && Math.abs(dx) <= MID && Math.abs(dy) <= MID) s += A[dx + MID] + A[dy + MID];
    else s += '~' + A[Math.floor((a - LO) / 83)] + A[(a - LO) % 83] + A[Math.floor((b - LO) / 83)] + A[(b - LO) % 83];
    x = a; y = b;
  }
  return s;
}
// back to [x0, y0, x1, y1, …], or null when it isn't one of ours
export function unpack(s) {
  if (typeof s !== 'string' || s[0] !== '~') return null; const p = []; let x = 0, y = 0;
  for (let i = 0; i < s.length;) {
    const far = s[i] === '~', n = [...s.slice(far ? i + 1 : i, far ? i + 5 : i + 2)].map((c) => AT.get(c)); if (n.length < (far ? 4 : 2) || n.includes(undefined)) return null;
    if (far) { x = n[0] * 83 + n[1] + LO; y = n[2] * 83 + n[3] + LO; i += 5; } else { x += n[0] - MID; y += n[1] - MID; i += 2; }
    if (x < LO || y < LO || x > HI || y > HI) return null; p.push(x, y);
  }
  return p;
}
// A picture from the database or a link: only what's right is kept (anyone could send anything).
export function clean(pic, okPage, okPaint) {
  if (!pic || typeof pic !== 'object' || typeof pic.p !== 'string' || !(pic.p === 'blank' || okPage(pic.p)) || !Array.isArray(pic.o)) return null;
  const w = (n) => Number.isFinite(n) && n >= 2 && n <= 100, in1 = (n) => n === 0 || n === 1, xy = (n) => Number.isInteger(n) && n >= 0 && n <= SIZE, line = (s) => !!unpack(s);
  const o = pic.o.slice(0, MAX_OPS).filter((a) => Array.isArray(a) && ((a[0] === 's' && okPaint(a[1]) && w(a[2]) && BRUSHES[a[3]] && in1(a[4]) && line(a[5]))
    || (a[0] === 'e' && w(a[1]) && in1(a[2]) && line(a[3])) || (a[0] === 'f' && okPaint(a[1]) && xy(a[2]) && xy(a[3]))
    || (a[0] === 'a' && okPaint(a[1]) && Array.isArray(a[2]) && a[2].length && a[2].length <= 400 && a[2].every(line))));
  return { p: pic.p, o };
}
// Fewer points for the same line (Douglas–Peucker), so a long scribble doesn't take much room.
export function thin(p, by = .8) {
  const n = p.length / 2; if (n < 3) return p; const keep = new Uint8Array(n), todo = [[0, n - 1]]; keep[0] = keep[n - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), ax = p[a * 2], ay = p[a * 2 + 1], dx = p[b * 2] - ax, dy = p[b * 2 + 1] - ay, L = dx * dx + dy * dy; let far = by, at = -1;
    for (let i = a + 1; i < b; i++) { const x = p[i * 2] - ax, y = p[i * 2 + 1] - ay, t = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0, d = Math.hypot(x - t * dx, y - t * dy); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  const q = []; for (let i = 0; i < n; i++) if (keep[i]) q.push(p[i * 2], p[i * 2 + 1]); return q;
}
// ---- shapes on a grid of n × n squares ----
// Every open place that's closed in by walls gets its own number (1, 2, …). Walls next to a place take its number too, up to
// `grow` steps in, so a color reaches under the middle of the line.
export function regions(wall, n, grow = 4) {
  const map = new Uint16Array(n * n), q = new Int32Array(n * n), sizes = [0]; let k = 0;
  for (let s = 0; s < n * n; s++) {
    if (wall[s] || map[s]) continue; let h = 0, t = 0; k++; q[t++] = s; map[s] = k;
    while (h < t) { const i = q[h++], x = i % n; if (x && !wall[i - 1] && !map[i - 1]) { map[i - 1] = k; q[t++] = i - 1; } if (x < n - 1 && !wall[i + 1] && !map[i + 1]) { map[i + 1] = k; q[t++] = i + 1; } if (i >= n && !wall[i - n] && !map[i - n]) { map[i - n] = k; q[t++] = i - n; } if (i < n * n - n && !wall[i + n] && !map[i + n]) { map[i + n] = k; q[t++] = i + n; } }
    sizes.push(t);
  }
  for (let g = 0; g < grow; g++) { const add = []; for (let i = 0; i < n * n; i++) if (!map[i]) { const x = i % n, m = (x && map[i - 1]) || (x < n - 1 && map[i + 1]) || (i >= n && map[i - n]) || (i < n * n - n && map[i + n]); if (m) add.push(i, m); } for (let j = 0; j < add.length; j += 2) map[add[j]] = add[j + 1]; }
  return { map, sizes, count: k };
}
// The one place a drop at (x, y) fills: a mask of 0 and 1, grown a little under the walls. null when (x, y) is in a wall.
export function flood(wall, n, x, y, grow = 2) {
  const s = y * n + x; if (wall[s]) return null; const m = new Uint8Array(n * n), q = new Int32Array(n * n); let h = 0, t = 0; m[s] = 1; q[t++] = s;
  const go = (i) => { if (!m[i] && !wall[i]) { m[i] = 1; q[t++] = i; } };
  while (h < t) { const i = q[h++], a = i % n; if (a) go(i - 1); if (a < n - 1) go(i + 1); if (i >= n) go(i - n); if (i < n * n - n) go(i + n); }
  let edge = q.subarray(0, t);
  for (let g = 0; g < grow; g++) { const add = []; for (const i of edge) { const a = i % n; for (const j of [a ? i - 1 : i, a < n - 1 ? i + 1 : i, i >= n ? i - n : i, i < n * n - n ? i + n : i]) if (!m[j]) { m[j] = 1; add.push(j); } } edge = add; }
  return m;
}
// The outline of a mask, and of the holes in it: a list of loops of points in paper sizes. Tiny specks are left out, and tiny holes are filled in
// (the gaps in chalk and spray; the color goes under the lines, so nothing is hidden).
export function outline(m, n, small = 30, hole = 260) {
  const at = (x, y) => x >= 0 && y >= 0 && x < n && y < n && m[y * n + x], W = n + 1, next = new Map(), put = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y * n + x]) { const a = y * W + x; if (!at(x, y - 1)) put(a, a + 1); if (!at(x + 1, y)) put(a + 1, a + 1 + W); if (!at(x, y + 1)) put(a + 1 + W, a + W); if (!at(x - 1, y)) put(a + W, a); }
  const loops = [];
  for (const [s, l] of next) while (l.length) {
    const p = []; let c = s, area = 0; do { const o = next.get(c), d = o.pop(); p.push(c % W, Math.floor(c / W)); area += (c % W) * Math.floor(d / W) - (d % W) * Math.floor(c / W); c = d; } while (c !== s && next.get(c)?.length);
    if (Math.abs(area) / 2 < (area > 0 ? small : hole)) continue;
    const half = Math.floor(p.length / 4) * 2, k = SIZE / n; loops.push([area, [...thin(p.slice(0, half + 2), 1), ...thin([...p.slice(half), p[0], p[1]], 1).slice(2)].map((v) => Math.round(v * k))]);
  }
  return loops.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 400).map((l) => l[1]);
}
