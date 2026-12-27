// The quickest way: when all 54 squares are known (from 📷 photos), find about 20 turns that solve the whole cube.
// This is the well-known two-phase search (Kociemba's): first turn the cube into one that needs only U, D and half turns
// of the other sides, then finish it. Its tables take about a second to make, the first time only.
import { at, permOf, PLACES, FACES, middle } from './engine.js';

const F6 = 'URFDLB', NAMES = [...F6].flatMap((f) => [f, f + '2', f + "'"]);
const corner = (s) => { const n = { U: [1, 1], D: [1, -1], R: [0, 1], L: [0, -1], F: [2, 1], B: [2, -1] }, p = [0, 0, 0]; for (const f of s) p[n[f][0]] = n[f][1]; return [...s].map((f) => at(...p, f)); };
// squares of each corner and edge, the U/D one first (for the four middle edges, the F/B one); corners go clockwise
const CO = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'].map(corner), ED = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'].map(corner);
const homeC = new Map(), homeE = new Map(); CO.forEach((q, i) => q.forEach((x, o) => homeC.set(x, [i, o]))); ED.forEach((q, i) => q.forEach((x, o) => homeE.set(x, [i, o])));
// For each turn: which slot goes where, and how it twists. Worked out from the cube itself, so it can't disagree with the pictures.
const MV = NAMES.map((m) => { const to = permOf(m); return { c: CO.map((q) => homeC.get(to[q[0]])), e: ED.map((q) => homeE.get(to[q[0]])) }; });
const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const rank = (p) => { let r = 0; for (let i = 0; i < p.length; i++) { let c = 0; for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++; r += c * fact[p.length - 1 - i]; } return r; };
const unrank = (r, n) => { const a = Array.from({ length: n }, (_, i) => i), o = []; for (let i = n - 1; i >= 0; i--) { const k = Math.floor(r / fact[i]); r %= fact[i]; o.push(a.splice(k, 1)[0]); } return o; };
const C = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return n < k ? 0 : Math.round(r); };
const rankS = (on) => { let r = 0, k = 4; for (let i = 11; i >= 0; i--) if (on[i]) r += C(i, k--); return r; }; const unrankS = (r) => { const on = Array(12).fill(false); let k = 4; for (let i = 11; i >= 0 && k; i--) if (C(i, k) <= r) { r -= C(i, k--); on[i] = true; } return on; };

let T = null;
function tables() {
  if (T) return T;
  const mk = (n, dec, enc, step, ms = MV.map((_, i) => i)) => { const t = new Uint16Array(n * ms.length); for (let i = 0; i < n; i++) { const s = dec(i); ms.forEach((m, j) => { t[i * ms.length + j] = enc(step(s, MV[m])); }); } return t; };
  const P2 = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];   // U, D and the half turns of R F L B
  const digits = (n, b, mod) => (i) => { const o = Array(n).fill(0); let s = 0; for (let k = n - 2; k >= 0; k--) { o[k] = i % b; s += o[k]; i = Math.floor(i / b); } o[n - 1] = (mod - s % mod) % mod; return o; }, und = (b) => (o) => { let r = 0; for (let k = 0; k < o.length - 1; k++) r = r * b + o[k]; return r; };
  const twist = mk(2187, digits(8, 3, 3), und(3), (o, m) => { const r = Array(8); m.c.forEach(([j, t], i) => { r[j] = (o[i] + t) % 3; }); return r; }), flip = mk(2048, digits(12, 2, 2), und(2), (o, m) => { const r = Array(12); m.e.forEach(([j, t], i) => { r[j] = o[i] ^ t; }); return r; }), slice = mk(495, unrankS, rankS, (o, m) => { const r = Array(12); m.e.forEach(([j], i) => { r[j] = o[i]; }); return r; });
  const cperm = mk(40320, (i) => unrank(i, 8), rank, (p, m) => { const r = Array(8); m.c.forEach(([j], i) => { r[j] = p[i]; }); return r; }, P2), eperm = mk(40320, (i) => unrank(i, 8), rank, (p, m) => { const r = Array(8); for (let i = 0; i < 8; i++) r[m.e[i][0]] = p[i]; return r; }, P2), sperm = mk(24, (i) => unrank(i, 4), rank, (p, m) => { const r = Array(4); for (let i = 0; i < 4; i++) r[m.e[i + 8][0] - 8] = p[i]; return r; }, P2);
  const prune = (A, a, B, b, nm, a0, b0) => { const d = new Int8Array(a * b).fill(-1); d[a0 * b + b0] = 0; let q = [a0 * b + b0], k = 0; while (q.length) { const nx = []; k++; for (const s of q) { const x = Math.floor(s / b), y = s % b; for (let m = 0; m < nm; m++) { const t = A[x * nm + m] * b + B[y * nm + m]; if (d[t] < 0) { d[t] = k; nx.push(t); } } } q = nx; } return d; };
  const s0 = rankS([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
  T = { P2, twist, flip, slice, cperm, eperm, sperm, s0, pT: prune(twist, 2187, slice, 495, 18, 0, s0), pF: prune(flip, 2048, slice, 495, 18, 0, s0), pC: prune(cperm, 40320, sperm, 24, 10, 0, 0), pE: prune(eperm, 40320, sperm, 24, 10, 0, 0) }; return T;
}
// Read the corners and edges. Says what's wrong if this can't be a real cube.
export function readCube(col) {
  if (FACES.some((f) => middle(col, f) !== f)) return { bad: 'hold' };
  const count = {}; for (const c of col) count[c] = (count[c] || 0) + 1; if (FACES.some((f) => count[f] !== 9)) return { bad: 'count', count };
  const ck = CO.map((q) => q.map((x) => PLACES[x].f)), ek = ED.map((q) => q.map((x) => PLACES[x].f)), cp = [], co = [], ep = [], eo = [];
  for (const q of CO) { const s = q.map((x) => col[x]); let f = null; ck.forEach((k, i) => { for (let o = 0; o < 3; o++) if (s[o] === k[0] && s[(o + 1) % 3] === k[1] && s[(o + 2) % 3] === k[2]) f = [i, o]; }); if (!f || cp.includes(f[0])) return { bad: 'corner', at: q }; cp.push(f[0]); co.push(f[1]); }
  for (const q of ED) { const s = q.map((x) => col[x]); let f = null; ek.forEach((k, i) => { if (s[0] === k[0] && s[1] === k[1]) f = [i, 0]; if (s[0] === k[1] && s[1] === k[0]) f = [i, 1]; }); if (!f || ep.includes(f[0])) return { bad: 'edge', at: q }; ep.push(f[0]); eo.push(f[1]); }
  const odd = (p) => { let n = 0; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) n++; return n % 2; };
  if (co.reduce((a, b) => a + b, 0) % 3) return { bad: 'twist' }; if (eo.reduce((a, b) => a + b, 0) % 2) return { bad: 'flip' }; if (odd(cp) !== odd(ep)) return { bad: 'swap' };
  return { cp, co, ep, eo };
}
export function quickest(col, ms = 900) {
  const c = readCube(col); if (c.bad) return null; const t = tables(), enc = (o, b) => { let r = 0; for (let k = 0; k < o.length - 1; k++) r = r * b + o[k]; return r; };
  const tw = enc(c.co, 3), fl = enc(c.eo, 2), sl = rankS(c.ep.map((e) => e >= 8)), end = Date.now() + ms; let best = null, stop = false; const way = [];
  const after = (a, b) => { const x = Math.floor(a / 3), y = Math.floor(b / 3); return x === y || (x === y + 3); };   // not the same side twice; opposite sides in one order
  const second = (cp, ep, sp, d, last) => { if (Math.max(t.pC[cp * 24 + sp], t.pE[ep * 24 + sp]) > d) return false; if (d === 0) return cp === 0 && ep === 0 && sp === 0; for (let j = 0; j < 10; j++) { const m = t.P2[j]; if (last >= 0 && after(last, m)) continue; way.push(m); if (second(t.cperm[cp * 10 + j], t.eperm[ep * 10 + j], t.sperm[sp * 10 + j], d - 1, m)) return true; way.pop(); } return false; };
  const finish = () => {
    let cp = c.cp.slice(), ep = c.ep.slice(); for (const m of way) { const a = Array(8), b = Array(12); MV[m].c.forEach(([j], i) => { a[j] = cp[i]; }); MV[m].e.forEach(([j], i) => { b[j] = ep[i]; }); cp = a; ep = b; }
    const n = way.length, C1 = rank(cp), E1 = rank(ep.slice(0, 8)), S1 = rank(ep.slice(8).map((x) => x - 8)), lim = Math.min(11, (best ? best.length : 31) - 1 - n);
    for (let d = 0; d <= lim; d++) { if (second(C1, E1, S1, d, n ? way[n - 1] : -1)) { best = way.slice(); way.length = n; if (best.length <= 20) stop = true; return; } way.length = n; if (Date.now() > end && best) { stop = true; return; } }
  };
  const first = (a, b, s, d, last) => { if (stop) return; if (Math.max(t.pT[a * 495 + s], t.pF[b * 495 + s]) > d) return; if (d === 0) { finish(); return; } for (let m = 0; m < 18; m++) { if (last >= 0 && after(last, m)) continue; way.push(m); first(t.twist[a * 18 + m], t.flip[b * 18 + m], t.slice[s * 18 + m], d - 1, m); way.pop(); if (stop) return; if (best && Date.now() > end) { stop = true; return; } } };
  for (let d = 0; d <= 12 && !stop; d++) { if (best && d >= best.length) break; first(tw, fl, sl, d, -1); } return best ? noBack(best.map((m) => NAMES[m])) : null;
}
// The back is hard to see, so spin the whole cube instead of ever turning it: fewest spins, by trying every way of holding it.
export function noBack(moves) {
  const ring = 'FRBL'; let now = [{ cost: 0, out: [] }, null, null, null];   // k = how many times it's been spun (y)
  const spin = ['', 'y', 'y2', "y'"], price = [0, 1, 1.2, 1];
  for (const m of moves) { const nx = [null, null, null, null], i = ring.indexOf(m[0]); for (let k = 0; k < 4; k++) if (now[k]) for (let s = 0; s < 4; s++) { const h = (k + s) % 4, f = i < 0 ? m[0] : ring[(i - h + 4) % 4]; if (f === 'B' || (i < 0 && s)) continue; const cost = now[k].cost + price[s]; if (!nx[h] || cost < nx[h].cost) nx[h] = { cost, out: [...now[k].out, ...(s ? [spin[s]] : []), f + m.slice(1)] }; } now = nx; }
  return now.filter(Boolean).sort((a, b) => a.cost - b.cost)[0].out;
}
