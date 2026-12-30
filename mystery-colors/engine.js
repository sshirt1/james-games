// 🎨 Mystery Colors: the rules, with no page code (test/engine.test.js).
// Progress: { done: { <picture>: 1 }, part: { <picture>: '<hex, one bit per colored square>' } }. Pictures are known by their
// place in pictures.js, so never reorder them: add new ones at the end.
export const empty = () => ({ done: {}, part: {} });
export function toHex(fill) { let h = ''; for (let i = 0; i < fill.length; i += 4) h += ((fill[i] ? 8 : 0) | (fill[i + 1] ? 4 : 0) | (fill[i + 2] ? 2 : 0) | (fill[i + 3] ? 1 : 0)).toString(16); return h; }
export function fromHex(h, n) { const f = Array(n).fill(false); for (let i = 0; i < n; i++) f[i] = !!(parseInt(h?.[i >> 2] || '0', 16) & (8 >> (i & 3))); return f; }
// two saves together: every picture finished or square colored on either one counts
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) {
    for (const k of Object.keys(x?.done || {})) if (/^\d{1,3}$/.test(k)) o.done[k] = 1;
    for (const [k, h] of Object.entries(x?.part || {})) {
      if (!/^\d{1,3}$/.test(k) || !/^[0-9a-f]{1,1024}$/.test(h)) continue;
      const p = o.part[k];
      o.part[k] = p ? [...(p.length > h.length ? p : h)].map((_, i) => (parseInt(p[i] || '0', 16) | parseInt(h[i] || '0', 16)).toString(16)).join('') : h;
    }
  }
  for (const k of Object.keys(o.done)) delete o.part[k];
  return o;
}
// the paint row: this picture's colors in a mixed-up order that's the same every time
export function paints(g, seed) {
  const list = [...new Set(g)].sort(); let r = seed * 7919 + 17;
  for (let i = list.length - 1; i > 0; i--) { r = (r * 1103515245 + 12345) % 2147483648; const j = r % (i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
// which square a touch at (x, y) colors: the one under it, or the closest one of the chosen color within reach (small fingers miss)
export function squareAt(g, n, fill, paint, x, y, reach) {
  const cx = Math.floor(x), cy = Math.floor(y), ok = (a, b) => a >= 0 && b >= 0 && a < n && b < n && !fill[b * n + a] && g[b * n + a] === paint;
  if (ok(cx, cy)) return cy * n + cx;
  let best = -1, bd = reach;
  for (let b = cy - 1; b <= cy + 1; b++) for (let a = cx - 1; a <= cx + 1; a++) if (ok(a, b)) {
    const d = Math.hypot(Math.max(a - x, 0, x - a - 1), Math.max(b - y, 0, y - b - 1)); if (d <= bd) { bd = d; best = b * n + a; } }
  return best;
}
