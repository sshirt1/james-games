// 📬 Take turns (Draw & Guess for two, played whenever you can): the rules, with no screen code, so the tests run in Node.
//
// One of you draws a word and sends it. When the other opens it, they get a minute to guess it (the clock starts when they
// tap Start and keeps going if they leave), then they draw one back. So there's always a turn waiting for one of you.
// It's a team game: two people trading drawings can't fairly beat each other (drawing badly would win), so you score
// together. A right guess is worth more the faster it comes, and 🔥 the streak counts drawings guessed in a row.
//
// The saved game (jg_async_games.state, game 'draw-guess'):
//   { v: 1, lv: 'easy'|'medium'|'hard'|'mix', n: drawings sent, tr: drawings tried, ok: drawings guessed, pts: points together,
//     st: streak now, best: best streak, u: [words already drawn, newest last],
//     z: a random key, d: the drawing waiting to be guessed { by: seat, x: the word (scrambled with z, so it isn't sitting in plain sight), s: packed strokes, t0: when the guess started },
//     last: the last guess { by: who drew, w: word, ok, ms, pts, s: packed strokes },
//     h: [{ by, w, ok, ms }, …] the last few, newest last }
// The seats are the order of the game's players. Only the two of them can read it.

export const GUESS_MS = 60000;    // a minute to guess, from tapping Start
export const HINT_AT = [30000, 45000];   // a letter shows at 30 s, another at 45 s (never more than half the word)
const KEEP_USED = 80, KEEP_H = 12, MAX_POINTS = 7000;

// ---------------------------------------------------------------- the word, lightly scrambled with the game's own key (z)
const key = (z) => { const k = String(z || 'draw-guess'); return (i) => k.charCodeAt(i % k.length) & 31; };
export function hide(word, z) { const k = key(z); return Array.from(String(word), (c, i) => String.fromCharCode(c.charCodeAt(0) ^ k(i))).join(''); }
export const show = hide;   // the same twice gives it back

// ---------------------------------------------------------------- drawings: strokes (pad.js) packed small
// A packed drawing is a list: [colorIndex, width, x0, y0, x1, y1, …] for a stroke (a negative colorIndex - 1 marks an old
// filled stroke), or [-1, stroke number, colorIndex] for a 🪣 fill. Only what shows after the last 🗑️ is kept.
export function pack(strokes, colors, eps = 1.2) {
  let cut = 0; strokes.forEach((s, i) => { if (s.clear) cut = i + 1; });
  const out = [], map = new Map(); let pts = 0;
  strokes.slice(cut).forEach((s, i) => {
    if (s.p) { const ci = Math.max(0, colors.indexOf(s.c)), p = simplify(s.p, eps); map.set(i, out.length); pts += p.length / 2; out.push([s.f ? -ci - 2 : ci, Math.round(s.w), ...p]); }
    else if (s.fill != null) { const j = s.fill < 0 ? -1 : map.get(s.fill - cut); if (j == null) return; out.push([-1, j, Math.max(0, colors.indexOf(s.c))]); }
  });
  if (pts <= MAX_POINTS) return out;
  if (eps < 8) return pack(strokes, colors, eps * 2);
  const every = Math.ceil(pts / MAX_POINTS);   // still too much: keep every few points (ends always kept)
  return out.map((a) => (a[0] === -1 ? a : [a[0], a[1], ...a.slice(2).filter((_, i, q) => { const j = i >> 1; return j % every === 0 || j === q.length / 2 - 1; })]));
}
export function unpack(packed, colors) {
  const out = [];
  for (const a of Array.isArray(packed) ? packed : []) {
    if (!Array.isArray(a) || a.length < 3) continue;
    if (a[0] === -1) { const i = +a[1]; if (Number.isInteger(i) && i >= -1 && i < out.length) out.push({ fill: i, c: colors[a[2]] || colors[0] }); continue; }
    const f = a[0] < -1, ci = f ? -a[0] - 2 : a[0], p = a.slice(2).map(Number).filter(Number.isFinite);
    if (p.length < 2) continue;
    out.push({ c: colors[ci] || colors[0], w: Math.max(2, Math.min(60, +a[1] || 12)), ...(f ? { f: 1 } : {}), p: p.slice(0, p.length - (p.length % 2)) });
  }
  return out;
}
export const pointsIn = (packed) => (packed || []).reduce((n, a) => n + (a[0] === -1 ? 0 : (a.length - 2) / 2), 0);
export const blank = (packed) => !(packed || []).some((a) => a[0] !== -1);

// Ramer–Douglas–Peucker: drops points that change the line by less than eps (in the drawing's 800×600 space)
export function simplify(p, eps) {
  const n = p.length / 2; if (n <= 2) return p.map(Math.round);
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = -1, best = eps;
    const ax = p[a * 2], ay = p[a * 2 + 1], bx = p[b * 2], by = p[b * 2 + 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const x = p[i * 2], y = p[i * 2 + 1], d = L ? Math.abs(dy * x - dx * y + bx * ay - by * ax) / L : Math.hypot(x - ax, y - ay);
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(Math.round(p[i * 2]), Math.round(p[i * 2 + 1]));
  return out;
}

// ---------------------------------------------------------------- words
const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
export function choices(words, lv, used = [], n = 3, rnd = Math.random) {
  const pool = (lv === 'mix' ? [...(words.easy || []), ...(words.medium || []), ...(words.hard || [])] : words[lv] || words.easy || []).slice();
  const seen = new Set(used.map(norm)); let fresh = pool.filter((w) => !seen.has(norm(w)));
  if (fresh.length < n) fresh = pool;
  for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
  return fresh.slice(0, n);
}
// The blanks for the guesser after ms: [null for a hidden letter, the letter, or ' ' for a gap]
export function blanksAt(word, ms) {
  const w = String(word), letters = [...w].map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0);
  const many = Math.min(HINT_AT.filter((t) => ms >= t).length, Math.floor(letters.length / 2));
  const order = letters.slice().sort((a, b) => ((a * 7 + w.length) % 11) - ((b * 7 + w.length) % 11));   // the same order every time
  const open = new Set(order.slice(0, many));
  return [...w].map((c, i) => (/[a-z0-9]/i.test(c) ? (open.has(i) ? c : null) : ' '));
}
// Points for a right guess after ms: 10 in the first few seconds, going down to 2 at the end of the minute
export const worth = (ms) => Math.max(2, 10 - Math.floor(Math.max(0, ms - 4000) / 7000));

// ---------------------------------------------------------------- the game
export const fresh = (lv) => ({ v: 1, z: Math.random().toString(36).slice(2, 10), lv: ['easy', 'medium', 'hard', 'mix'].includes(lv) ? lv : 'easy', n: 0, ok: 0, pts: 0, st: 0, best: 0, u: [], h: [] });
// What the player in seat k does now: 'guess' (a drawing waits for them), 'draw', or 'wait'
export function step(S, k, myTurn) { if (!myTurn) return 'wait'; return S.d && S.d.by !== k ? 'guess' : 'draw'; }
// Send a drawing (the new state): who drew it (seat), the word and the packed strokes
export function sendDrawing(S, k, word, packed) {
  const T = structuredClone(S); T.d = { by: k, x: hide(word, T.z), s: packed, t0: null }; T.n = (T.n || 0) + 1; return T;
}
export const startGuess = (S, now = Date.now()) => { const T = structuredClone(S); if (T.d && !T.d.t0) T.d.t0 = now; return T; };
export const wordOf = (S) => (S.d ? show(S.d.x, S.z) : '');
// How much of the minute is gone (the clock never stops once started)
export const used = (S, now = Date.now()) => (S.d?.t0 ? Math.max(0, now - S.d.t0) : 0);
// The guess is over: ok (right) and how long it took. Gives back the new state.
export function finishGuess(S, ok, ms) {
  const T = structuredClone(S), d = T.d; if (!d) return T;
  const w = show(d.x, T.z), t = Math.max(0, Math.min(GUESS_MS, Math.round(ms))), pts = ok ? worth(t) : 0;
  T.last = { by: d.by, w, ok: !!ok, ms: t, pts, s: d.s };
  T.h = [...(T.h || []), { by: d.by, w, ok: !!ok, ms: t }].slice(-KEEP_H);
  T.u = [...(T.u || []), w].slice(-KEEP_USED);
  T.tr = (T.tr || 0) + 1;
  if (ok) { T.ok = (T.ok || 0) + 1; T.pts = (T.pts || 0) + pts; T.st = (T.st || 0) + 1; T.best = Math.max(T.best || 0, T.st); } else T.st = 0;
  delete T.d; return T;
}
export const checkGuess = (word, guess) => {
  const w = norm(word), g = norm(guess); if (!g) return 'wrong'; if (g === w) return 'right';
  if (w.length < 4 || Math.abs(w.length - g.length) > 1) return 'wrong';
  // one letter added, missing, changed or two swapped
  if (w.length === g.length) { const d = []; for (let i = 0; i < w.length; i++) if (w[i] !== g[i]) d.push(i); return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && w[d[0]] === g[d[1]] && w[d[1]] === g[d[0]]) ? 'close' : 'wrong'; }
  const [s, l] = w.length < g.length ? [w, g] : [g, w]; let i = 0; while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1) ? 'close' : 'wrong';
};
