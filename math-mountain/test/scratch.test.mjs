// The scratch pad's box always fits the screen, and the corner across from the dragged one stays put.
// Run: node math-mountain/test/scratch.test.mjs
import assert from 'node:assert';
import { fit, stretch } from '../scratch.js';
for (const [W, H] of [[390, 664], [320, 480], [1180, 820], [820, 1180]]) for (let k = 0; k < 5000; k++) {
  const r = (n) => Math.round((Math.random() * 3 - 1) * n), b = fit({ x: r(W), y: r(H), w: r(W), h: r(H) }, W, H);
  for (const c of ['', 'nw', 'ne', 'sw', 'se']) {
    const a = c ? stretch(b, c, r(W), r(H), W, H) : b;
    assert(a.x >= 0 && a.y >= 0 && a.x + a.w <= W && a.y + a.h <= H && a.w >= 250 && a.h >= 190, JSON.stringify({ W, H, b, c, a }));
    if (c) { if (c[1] === 'e') assert.equal(a.x, b.x); else assert.equal(a.x + a.w, b.x + b.w); if (c[0] === 's') assert.equal(a.y, b.y); else assert.equal(a.y + a.h, b.y + b.h); }
  }
}
console.log('OK: the scratch pad fits every screen');
