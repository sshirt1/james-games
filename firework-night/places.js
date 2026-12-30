// 🌃 The places a show can be. Every one is drawn here: paintScene(k, …) gives the sky behind the fireworks and the dark shapes in front.
// k is the place's number in SCENES (engine.js). Real places are simple drawings of their famous buildings, laid out around the middle.
import { COLORS, SCENES, rng } from './engine.js';
const TAU = Math.PI * 2;
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export function paintScene(k, W, H, ground, seed = 3) {
  const back = cv(W, H), front = cv(W, H), b = back.getContext('2d'), f = front.getContext('2d'), r = rng(seed + k), u = Math.min(W, H * 1.15), name = SCENES[k][0];
  const sky = b.createLinearGradient(0, 0, 0, ground); sky.addColorStop(0, '#03040f'); sky.addColorStop(.55, '#0a1030'); sky.addColorStop(1, ['#23305c', '#3a2c55', '#2d2757', '#33305f', '#3d2f58', '#3c3358', '#28335f', '#27395c', '#40305a', '#2f3158', '#26386a', '#2c3566', '#2b3a66', '#2a3460', '#2d3360', '#33305a', '#352d5e'][k] || '#28335f'); b.fillStyle = sky; b.fillRect(0, 0, W, ground);
  for (let i = 0; i < W * ground / 4200; i++) { b.globalAlpha = .2 + r() * .7; b.fillStyle = ['#fff', '#cfe0ff', '#ffe9cf'][Math.floor(r() * 3)]; const s = r() ** 5 * 1.6 + .5; b.beginPath(); b.arc(r() * W, r() ** 1.3 * ground, s, 0, TAU); b.fill(); } b.globalAlpha = 1;
  const wat = b.createLinearGradient(0, ground, 0, H); wat.addColorStop(0, '#1a2447'); wat.addColorStop(1, '#050816'); b.fillStyle = wat; b.fillRect(0, ground, W, H - ground);
  const hill = (base, amp, col, n) => { f.fillStyle = col; f.beginPath(); f.moveTo(0, ground + 1); const p = [r() * 9, r() * 9, r() * 9]; for (let x = 0; x <= W + 8; x += 8) { const a = (x / W) * n; f.lineTo(x, ground - base - amp * (.5 + .3 * Math.sin(a + p[0]) + .2 * Math.sin(a * 2.7 + p[1]) + .08 * Math.sin(a * 7 + p[2]))); } f.lineTo(W, ground + 1); f.fill(); };
  const lamp = (x, y, c, s = 1.6) => { f.fillStyle = c; f.fillRect(x - s / 2, y - s / 2, s, s); b.globalAlpha = .2; b.fillStyle = c; b.fillRect(x - s / 2, ground + 2, s, (H - ground) * (.2 + r() * .35)); b.globalAlpha = 1; };

  // ---- for real places: v goes across from the middle, h up from the water, both in parts of u ----
  const m = W / 2, X = (v) => m + v * u, Y = (h) => ground - h * u, D1 = '#161c3c', D2 = '#0a0e22', EDGE = '#39436f', WARM = '#ffd98a', px = Math.max(1.4, u * .0026);
  const poly = (pts, col = D2) => { f.fillStyle = col; f.beginPath(); pts.forEach(([v, h], i) => (i ? f.lineTo(X(v), Y(h)) : f.moveTo(X(v), Y(h)))); f.closePath(); f.fill(); };
  const line = (pts, col, w = px, a = 1) => { f.strokeStyle = col; f.lineWidth = w; f.globalAlpha = a; f.beginPath(); pts.forEach(([v, h], i) => (i ? f.lineTo(X(v), Y(h)) : f.moveTo(X(v), Y(h)))); f.stroke(); f.globalAlpha = 1; };
  const dot = (v, h, c, s = px * 1.3) => { f.fillStyle = c; f.beginPath(); f.arc(X(v), Y(h), s / 1.4, 0, TAU); f.fill(); };
  // a glow on the sky behind something lit up
  const glow = (v, h, R0, c, a = .35) => { const g = b.createRadialGradient(X(v), Y(h), 0, X(v), Y(h), R0 * u); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); b.globalAlpha = a; b.fillStyle = g; b.fillRect(X(v - R0), Y(h + R0), R0 * 2 * u, Math.min(R0 * 2 * u, ground - Y(h + R0))); b.globalAlpha = 1; };
  // windows inside a shape (left and right edges at a height)
  const windows = (v0, v1, h0, h1, lit = .3, side = (h) => [v0, v1], cool = .2) => { const s = Math.max(1.5, u * .0029); for (let y = Y(h1) + s * 2.4; y < Y(h0) - s * 2.4; y += s * 3.1) { const [a, c] = side((ground - y) / u); for (let x = X(a) + s * 1.6; x < X(c) - s * 2; x += s * 2.7) if (r() < lit) { f.globalAlpha = .35 + r() * .55; f.fillStyle = r() < cool ? '#c4dcff' : WARM; f.fillRect(x, y, s, s * 1.35); } } f.globalAlpha = 1; };
  const slab = (v, w, h, lit = .3, col = D2, h0 = 0) => { poly([[v - w / 2, h0], [v - w / 2, h], [v + w / 2, h], [v + w / 2, h0]], col); line([[v - w / 2, h], [v + w / 2, h]], EDGE, 1, .7); windows(v - w / 2, v + w / 2, h0, h, lit); };
  const mast = (v, h0, h1, c = '#ff5a4d', w = px) => { line([[v, h0], [v, h1]], '#515b87', w); dot(v, h1, c); };
  const fill = (lo, hi, lit, col, from = 0, to = W) => { for (let x = from - r() * u * .03; x < to;) { const w = u * (.026 + r() * .042), h = u * (lo + r() ** 1.7 * hi), v = (x + w / 2 - m) / u; slab(v, w / u, h / u, lit, col); x += w + (r() < .3 ? u * .006 : 0); } };
  const quay = (n = 18, cs = ['#ffcf7a', '#ff9f6b', '#bcd8ff']) => { f.fillStyle = '#05070f'; f.fillRect(0, ground - u * .008, W, u * .008 + 1); for (let i = 0; i < n * W / u; i++) lamp(W * r(), ground - u * .007, cs[i % cs.length], 2); };
  const trees = (h, col = '#060a16') => { f.save(); f.beginPath(); f.rect(0, 0, W, ground); f.clip(); f.fillStyle = col; for (let x = -10; x < W + 10; x += u * .014) { f.beginPath(); f.arc(x, ground - u * h * .3, u * h * (.5 + r() * .55), 0, TAU); f.fill(); } f.restore(); };
  const wheel = (v, h, R0, spokes, cols, legs = true) => { const cx = X(v), cy = Y(h), rr = R0 * u; f.strokeStyle = '#424c7a'; f.lineWidth = px; if (legs) for (const s of [-1, 1]) { f.beginPath(); f.moveTo(cx, cy); f.lineTo(cx + s * rr * .5, ground); f.stroke(); } f.beginPath(); f.arc(cx, cy, rr, 0, TAU); f.stroke(); f.lineWidth = 1; f.globalAlpha = .6; for (let i = 0; i < spokes; i++) { const a = i / spokes * TAU; f.beginPath(); f.moveTo(cx, cy); f.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); f.stroke(); } f.globalAlpha = 1; for (let i = 0; i < spokes * 2; i++) { const a = i / spokes * Math.PI; f.fillStyle = cols[i % cols.length]; f.beginPath(); f.arc(cx + rr * Math.cos(a), cy + rr * Math.sin(a), px * .95, 0, TAU); f.fill(); } };
  // a hanging bridge: towers at v0 and v1, the road at `road`
  const hang = (v0, v1, road, top, col, ends = .16, light = WARM) => { const span = v1 - v0, cab = (v) => road + .012 + (top - road - .012) * ((v - (v0 + v1) / 2) / (span / 2)) ** 2; const N = 40, c = Array.from({ length: N + 1 }, (_, i) => { const v = v0 + span * i / N; return [v, cab(v)]; }); line(c, col, px * 1.2); for (let i = 1; i < N; i++) line([[c[i][0], c[i][1]], [c[i][0], road]], col, 1, .55);
    for (const [v, s] of [[v0, -1], [v1, 1]]) { const e = Array.from({ length: 13 }, (_, i) => [v + s * ends * i / 12, top - (top - road) * (1 - (1 - i / 12) ** 1.7)]); line(e, col, px * 1.2); e.slice(1, 12).forEach((q) => line([q, [q[0], road]], col, 1, .55)); } poly([[v0 - ends, road], [v1 + ends, road], [v1 + ends, road - .008], [v0 - ends, road - .008]], col); for (let v = v0 - ends; v <= v1 + ends; v += .017) dot(v, road + .004, light, px); };

  const paint = {
    lake() {
      hill(u * .02, u * .11, '#0e1530', 5); hill(0, u * .06, '#080d20', 9);
      for (let x = 0; x < W; x += u * .012 + r() * u * .035) { const h = u * (.02 + r() * .05), w = h * .42; f.fillStyle = '#04070f'; for (let j = 0; j < 3; j++) { const y = ground - h * (.12 + j * .28); f.beginPath(); f.moveTo(x - w * (.6 - j * .14), y); f.lineTo(x, y - h * .42); f.lineTo(x + w * (.6 - j * .14), y); f.fill(); } f.fillRect(x - 1, ground - h * .15, 2, h * .15); }
      for (let i = 0; i < 5; i++) lamp(W * (.1 + r() * .8), ground - 4 - r() * u * .02, '#ffcf7a', 2);
    },
    city() {
      for (const [col, lo, hi, lit] of [['#141a38', .05, .2, .12], ['#080b1a', .02, .13, .3]]) for (let x = -10; x < W;) {
        const w = u * (.03 + r() * .06), h = u * (lo + r() ** 1.6 * hi), y = ground - h; f.fillStyle = col; f.fillRect(x, y, w, h + 1); if (r() < .25) f.fillRect(x + w / 2 - 1, y - u * .03, 2, u * .03); if (r() < .2) { f.beginPath(); f.moveTo(x, y); f.lineTo(x + w / 2, y - w * .5); f.lineTo(x + w, y); f.fill(); }
        const s = Math.max(1.6, u * .0032); for (let a = x + s * 2; a < x + w - s * 2; a += s * 3) for (let c = y + s * 2.5; c < ground - s * 3; c += s * 3.6) if (r() < lit) { f.globalAlpha = .35 + r() * .5; f.fillStyle = r() < .8 ? '#ffd98a' : '#bcd8ff'; f.fillRect(a, c, s, s * 1.3); } f.globalAlpha = 1; x += w + (r() < .3 ? u * .012 : 1); }
      for (let i = 0; i < 16; i++) lamp(W * r(), ground - 3, ['#ffcf7a', '#ff9f6b', '#bcd8ff'][i % 3], 2);
    },
    fair() {
      hill(0, u * .035, '#090c1e', 7); const cx = W * .78, rr = u * .13, cy = ground - rr * 1.2; f.strokeStyle = '#1a1f3d'; f.lineWidth = Math.max(1.5, u * .003); for (const s of [-1, 1]) { f.beginPath(); f.moveTo(cx, cy); f.lineTo(cx + s * rr * .55, ground); f.stroke(); }
      f.beginPath(); f.arc(cx, cy, rr, 0, TAU); f.stroke(); f.beginPath(); f.arc(cx, cy, rr * .9, 0, TAU); f.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a); f.beginPath(); f.moveTo(cx, cy); f.lineTo(x, y); f.stroke(); f.fillStyle = '#0b0f22'; f.beginPath(); f.arc(x, y + rr * .07, rr * .075, 0, TAU); f.fill(); for (let j = 1; j < 6; j++) { f.fillStyle = COLORS[(i + j) % 8][1]; f.globalAlpha = .75; f.fillRect(cx + (x - cx) * j / 5 - 1, cy + (y - cy) * j / 5 - 1, 2.4, 2.4); } f.globalAlpha = 1; }
      for (let i = 0, x = W * .03; x < W * .6; i++) { const w = u * (.09 + r() * .05), h = u * (.05 + r() * .025); for (let j = 0; j < 6; j++) { f.fillStyle = j % 2 ? '#141735' : ['#3a1730', '#173a35', '#33270f'][i % 3]; f.beginPath(); f.moveTo(x + w * j / 6, ground); f.lineTo(x + w * (j + 1) / 6, ground); f.lineTo(x + w * (.5 + (j + 1 - 3) * .1), ground - h * .55); f.lineTo(x + w / 2, ground - h); f.lineTo(x + w * (.5 + (j - 3) * .1), ground - h * .55); f.fill(); } for (let j = 0; j < 7; j++) lamp(x + w * j / 6, ground - h * .5 + Math.sin(j / 6 * Math.PI) * h * .1, COLORS[(i + j) % 8][1], 2); x += w + u * (.02 + r() * .05); }
    },
    chicago() {
      fill(.05, .09, .12, D1); fill(.03, .06, .2, '#10152f');
      // the tall black one made of tubes that stop at different heights, with two white masts
      const w = -.2; for (const [a, h] of [[-1, .2], [1, .235], [0, .285]]) slab(w + a * .021, .0215, h, .3, '#090c1c'); slab(w, .063, .16, .25, '#090c1c'); for (const s of [-.006, .006]) mast(w + s, .285, .345, '#fff'); line([[w - .0105, .283], [w + .0105, .283]], '#fff', px * 1.2);
      slab(.03, .043, .222, .42, '#1a2145'); line([[.03 - .0215, .221], [.03 + .0215, .221]], '#dfe8ff', px);   // a plain white tower
      poly([[.093, 0], [.093, .165], [.108, .185], [.108, .192], [.1155, .212], [.123, .192], [.123, .185], [.138, .165], [.138, 0]], '#0c1129'); windows(.093, .138, 0, .165, .4); mast(.1155, .21, .238, '#fff'); line([[.093, .165], [.1155, .196], [.138, .165]], '#9fd0ff', px);
      poly([[-.022, 0], [-.022, .128], [.012, .168], [.012, 0]], '#0e1330'); windows(-.022, .012, 0, .126, .38); line([[-.022, .128], [.012, .168]], '#fff', px * 1.3); line([[-.018, .118], [.012, .152]], '#fff', 1, .5);   // the slanted roof
      for (const v of [-.105, -.075]) { slab(v, .023, .122, .55, '#1b1838'); for (let h = .02; h < .12; h += .0075) for (const s of [-1, 1]) dot(v + s * .0115, h, '#2a2852', px * 1.8); }   // two round corncob towers
      { const v = -.145, s = .0165; poly([[v - s, 0], [v - s, .15], [v - s * .75, .15], [v - s * .75, .19], [v - s * .45, .19], [v - s * .45, .215], [v + s * .45, .215], [v + s * .45, .19], [v + s * .75, .19], [v + s * .75, .15], [v + s, .15], [v + s, 0]], '#16224a'); windows(v - s, v + s, 0, .15, .45, undefined, .7); mast(v, .215, .265, '#bcd8ff'); }
      // the tower that gets thinner, with big X shapes on it
      { const v = .25, side = (h) => [v - .032 + h * .058, v + .032 - h * .058], T = .252; poly([[v - .032, 0], [side(T)[0], T], [side(T)[1], T], [v + .032, 0]], '#080b19'); windows(v - .032, v + .032, 0, T, .26, side); for (let i = 0; i < 5; i++) { const a = side(T * i / 5), c = side(T * (i + 1) / 5); line([[a[0], T * i / 5], [c[1], T * (i + 1) / 5]], '#48527e'); line([[a[1], T * i / 5], [c[0], T * (i + 1) / 5]], '#48527e'); } line([side(T).map((q, i) => (i ? T : q)), [side(T)[1], T]], '#fff', px * 1.6); for (const s of [-.008, .008]) mast(v + s, T, T + .062, '#fff'); glow(v, T, .07, '#8fa8ff'); }
      slab(.185, .034, .14, .3); slab(-.255, .034, .15, .32); slab(-.3, .04, .1, .3); slab(.31, .036, .11, .35); slab(-.35, .036, .13, .3); slab(-.045, .03, .1, .35); slab(.065, .03, .11, .35);
      wheel(.4, .058, .046, 14, ['#ff6b6b', '#fff', '#4dabf7']); poly([[.33, 0], [.33, .014], [.5, .014], [.5, 0]], '#0b0f24'); for (let v = .335; v < .5; v += .012) dot(v, .012, WARM, px); quay();
    },
    newyork() {
      fill(.06, .1, .14, D1); fill(.03, .07, .24, '#0f142e');
      // the one with the colored top
      { const v = 0; slab(v, .078, .1, .35, '#0d1230'); slab(v, .058, .16, .38, '#0d1230'); slab(v, .042, .225, .42, '#0e1434'); slab(v, .026, .243, .5, '#3a2150'); poly([[v - .011, .243], [v - .007, .268], [v + .007, .268], [v + .011, .243]], '#ff5a7a'); line([[v - .021, .227], [v - .013, .243]], '#ff5a7a'); line([[v + .021, .227], [v + .013, .243]], '#ff5a7a'); mast(v, .268, .322); glow(v, .25, .1, '#ff5a7a', .4); }
      // the one with shining arches
      { const v = .14; slab(v, .046, .13, .35); slab(v, .031, .19, .4, '#0d1230'); for (let i = 0; i < 5; i++) { const w = .0155 * (1 - i * .19), h = .19 + i * .0095; f.fillStyle = i % 2 ? '#7d8bc4' : '#b9c6f5'; f.beginPath(); f.ellipse(X(v), Y(h), w * u, .02 * u, 0, Math.PI, 0); f.fill(); } poly([[v - .004, .236], [v, .29], [v + .004, .236]], '#cdd8ff'); glow(v, .22, .07, '#b9c6f5', .3); }
      // the tallest, with long triangles for sides
      { const v = -.215, T = .27; poly([[v - .028, 0], [v - .028, .03], [v - .019, T], [v + .019, T], [v + .028, .03], [v + .028, 0]], '#16204a'); windows(v - .028, v + .028, 0, T, .34, (h) => [v - .028 + h * .033, v + .028 - h * .033], .6); poly([[v - .028, .03], [v, T], [v + .028, .03]], 'rgba(150,180,255,.16)'); line([[v - .019, T], [v + .019, T]], '#fff', px); mast(v, T, .345, '#fff', px * 1.3); glow(v, .3, .06, '#bcd8ff'); }
      slab(.075, .017, .262, .5, '#131a3c');   // the pencil tower
      slab(-.06, .034, .15, .35); slab(-.105, .038, .185, .4, '#0c1230'); poly([[-.124, .185], [-.105, .203], [-.086, .185]], '#0c1230'); slab(-.155, .034, .145, .4); slab(-.27, .036, .15, .4); slab(-.31, .032, .11, .4); slab(.2, .04, .15, .35); poly([[.225, 0], [.225, .135], [.262, .168], [.262, 0]], '#101634'); windows(.225, .262, 0, .134, .4); slab(.285, .03, .12, .4); slab(.045, .026, .14, .4); slab(.105, .026, .15, .4);
      hang(.33, .53, .036, .1, '#4a4f77', .07, '#ffe9b0'); for (const v of [.33, .53]) { poly([[v - .011, 0], [v - .011, .106], [v + .011, .106], [v + .011, 0]], '#2c2f52'); for (const s of [-.0048, .0048]) poly([[v + s - .003, .045], [v + s - .003, .078], [v + s, .088], [v + s + .003, .078], [v + s + .003, .045]], '#0a0e22'); }
      // the lady with the torch, on her island
      { const v = -.42, g = '#5fb09a', q = '#3d7d72'; poly([[v - .07, 0], [v - .06, .012], [v + .06, .012], [v + .07, 0]], '#070b18'); poly([[v - .026, .01], [v - .021, .03], [v + .021, .03], [v + .026, .01]], '#4b4666'); poly([[v - .013, .03], [v - .01, .062], [v + .01, .062], [v + .013, .03]], '#6a6285'); poly([[v - .0115, .062], [v - .008, .095], [v - .0065, .108], [v + .0065, .108], [v + .009, .094], [v + .0115, .062]], g); line([[v - .004, .064], [v - .001, .1]], q, 1); line([[v + .005, .064], [v + .003, .1]], q, 1); line([[v - .005, .104], [v - .0115, .124], [v - .012, .134]], g, px * 1.8); line([[v + .006, .102], [v + .012, .091]], g, px * 1.7); f.fillStyle = g; f.beginPath(); f.arc(X(v), Y(.114), u * .0056, 0, TAU); f.fill(); for (let i = -3; i <= 3; i++) line([[v, .115], [v + Math.sin(i * .42) * .0125, .115 + Math.cos(i * .42) * .0125]], g, 1); dot(v - .012, .138, '#ffc94d', px * 3); glow(v - .012, .138, .035, '#ffc94d', .8); glow(v, .09, .08, '#7fe0c8', .35); }
      quay();
    },
    sanfrancisco() {
      hill(u * .025, u * .1, '#121836', 4); for (let i = 0; i < 60 * W / u; i++) { const x = r() * W; f.globalAlpha = .5; f.fillStyle = WARM; f.fillRect(x, ground - u * (.01 + r() * .035), 1.6, 1.6); } f.globalAlpha = 1;
      fill(.03, .07, .24, '#0f142e', X(.1), Math.min(W, X(.52)));
      poly([[.215, 0], [.244, .245], [.273, 0]], '#1b2348'); windows(.215, .273, 0, .2, .45, (h) => [.215 + h * .118, .273 - h * .118], .5); dot(.244, .246, '#fff', px * 2); glow(.244, .24, .06, '#fff', .4); poly([[.226, .09], [.218, .105], [.233, .15]], '#1b2348'); poly([[.262, .09], [.27, .105], [.255, .15]], '#1b2348');   // the pyramid
      { const v = .34; f.fillStyle = '#141c40'; f.beginPath(); f.moveTo(X(v - .026), ground); f.lineTo(X(v - .026), Y(.16)); f.bezierCurveTo(X(v - .025), Y(.235), X(v - .012), Y(.252), X(v), Y(.252)); f.bezierCurveTo(X(v + .012), Y(.252), X(v + .025), Y(.235), X(v + .026), Y(.16)); f.lineTo(X(v + .026), ground); f.fill(); windows(v - .026, v + .026, 0, .19, .42, undefined, .5); for (let h = .205; h < .247; h += .009) line([[v - .018 + (h - .205) * .2, h], [v + .018 - (h - .205) * .2, h]], '#7fd0ff', px, .8); glow(v, .22, .07, '#7fd0ff'); }
      slab(.295, .032, .15, .4); slab(.385, .034, .165, .4); slab(.18, .034, .11, .38); slab(.425, .036, .12, .38); slab(.145, .03, .08, .38);
      hang(-.36, -.03, .06, .2, '#d6502f', .13, '#ffd9a0'); for (const v of [-.36, -.03]) { for (const s of [-.0085, .0085]) poly([[v + s - .0042, 0], [v + s - .0034, .206], [v + s + .0034, .206], [v + s + .0042, 0]], '#e0563a'); for (const h of [.04, .092, .13, .164, .196]) poly([[v - .0085, h], [v - .0085, h + .008], [v + .0085, h + .008], [v + .0085, h]], '#e0563a'); poly([[v - .02, 0], [v - .018, .014], [v + .018, .014], [v + .02, 0]], '#33203a'); dot(v, .213, '#ff5a4d', px * 1.6); glow(v, .12, .11, '#ff7a45', .35); }
      { const x0 = -.51 * W / u - .1; poly([[x0, 0], [x0, .085], [-.53, .07], [-.47, .04], [-.44, 0]], '#0a0f22'); } quay(10);
    },
    washington() {
      trees(.05, '#0b1128');
      { const v = -.03; poly([[v - .0125, 0], [v - .0088, .27], [v, .288], [v + .0088, .27], [v + .0125, 0]], '#d9dcf0'); poly([[v, 0], [v, .288], [v + .0088, .27], [v + .0125, 0]], '#9aa0c8'); dot(v - .003, .272, '#ff5a4d', px * 1.2); dot(v + .003, .272, '#ff5a4d', px * 1.2); glow(v, .13, .16, '#e8ecff', .35); for (let i = -5; i <= 5; i++) { line([[v + i * .011, .012], [v + i * .011, .03]], '#8d94bd', 1); } }
      // the big dome
      { const v = .27, C = '#e6e8f7', S = '#a5abd0'; for (const [w, h0, h1] of [[.3, .012, .058], [.13, .058, .072]]) poly([[v - w / 2, h0], [v - w / 2, h1], [v + w / 2, h1], [v + w / 2, h0]], S); poly([[v - .034, .058], [v - .034, .07], [v, .084], [v + .034, .07], [v + .034, .058]], C); for (let a = -.142; a < .145; a += .0092) line([[v + a, .02], [v + a, .054]], Math.abs(a) < .035 ? '#fff' : '#d3d7ee', px * .9); for (let a = -.142; a < .145; a += .0184) dot(v + a + .0045, .034, WARM, px); poly([[v - .031, .078], [v - .031, .108], [v + .031, .108], [v + .031, .078]], C); for (let a = -.027; a < .03; a += .0068) line([[v + a, .08], [v + a, .106]], S, px * .9); f.fillStyle = C; f.beginPath(); f.ellipse(X(v), Y(.108), .028 * u, .046 * u, 0, Math.PI, 0); f.fill(); for (const a of [-.017, -.008, .001, .01, .019]) { f.strokeStyle = S; f.lineWidth = 1; f.beginPath(); f.moveTo(X(v + a), Y(.108)); f.quadraticCurveTo(X(v + a * .95), Y(.138), X(v + a * .2), Y(.152)); f.stroke(); } poly([[v - .006, .15], [v - .006, .167], [v + .006, .167], [v + .006, .15]], C); poly([[v - .0035, .167], [v, .186], [v + .0035, .167]], '#cfd3ec'); glow(v, .1, .2, '#fff1d0', .42); }
      // the temple with the columns
      { const v = -.3; poly([[v - .1, 0], [v - .09, .016], [v + .09, .016], [v + .1, 0]], '#8e94bb'); poly([[v - .08, .016], [v - .08, .078], [v + .08, .078], [v + .08, .016]], '#4d4a63'); glow(v, .05, .14, '#ffe3b0', .4); poly([[v - .02, .018], [v - .02, .06], [v + .02, .06], [v + .02, .018]], '#ffd58c'); for (let i = 0; i < 12; i++) { const a = -.077 + i * .014; poly([[v + a - .0027, .016], [v + a - .0027, .066], [v + a + .0027, .066], [v + a + .0027, .016]], '#f1f0f8'); } poly([[v - .084, .066], [v - .084, .08], [v + .084, .08], [v + .084, .066]], '#dfe1f2'); poly([[v - .06, .08], [v - .06, .096], [v + .06, .096], [v + .06, .08]], '#b7bbda'); }
      trees(.024); quay(16, ['#ffcf7a', '#fff']);
    },
    seattle() {
      // the snowy mountain far away
      { const v = .3, P = [[v - .34, .02], [v - .2, .085], [v - .1, .16], [v - .045, .212], [v - .015, .222], [v + .02, .218], [v + .06, .185], [v + .13, .12], [v + .25, .055], [v + .36, .02]]; poly(P, '#3a4575'); poly([[v - .125, .14], [v - .045, .212], [v - .015, .222], [v + .02, .218], [v + .06, .185], [v + .1, .147], [v + .072, .152], [v + .05, .125], [v + .028, .16], [v + .005, .118], [v - .02, .155], [v - .05, .12], [v - .075, .152], [v - .1, .13]], '#aab6e0'); } hill(u * .02, u * .05, '#1b2450', 5);
      fill(.03, .08, .22, '#10152f', X(-.2), W);
      { const v = -.3; for (const s of [-1, 1]) { f.strokeStyle = '#dfe5fb'; f.lineWidth = px * 1.7; f.beginPath(); f.moveTo(X(v + s * .027), ground); f.quadraticCurveTo(X(v + s * .0035), Y(.11), X(v + s * .0075), Y(.215)); f.stroke(); } line([[v, 0], [v, .22]], '#aab3da', px * 2); poly([[v - .017, .085], [v - .017, .092], [v + .017, .092], [v + .017, .085]], '#aab3da'); poly([[v - .012, .214], [v - .042, .228], [v - .044, .233], [v + .044, .233], [v + .042, .228], [v + .012, .214]], '#eef1ff'); poly([[v - .032, .233], [v - .029, .243], [v + .029, .243], [v + .032, .233]], '#ffb35c'); poly([[v - .036, .243], [v - .012, .255], [v + .012, .255], [v + .036, .243]], '#dfe5fb'); poly([[v - .005, .255], [v, .285], [v + .005, .255]], '#cfd7f5'); mast(v, .28, .315); glow(v, .24, .11, '#ffd9a0', .5); for (let i = -4; i <= 4; i++) dot(v + i * .0095, .2305, WARM, px); }
      { const v = -.02; for (const [w, h] of [[.056, .2], [.044, .235], [.028, .258]]) slab(v + (.056 - w) * .3, w, h, .25, '#070a18'); }
      slab(.06, .04, .17, .4, '#131a3c'); poly([[.09, 0], [.09, .15], [.106, .178], [.122, .15], [.122, 0]], '#0e1431'); windows(.09, .122, 0, .15, .4); slab(-.075, .036, .15, .38); slab(.16, .036, .14, .4); slab(.21, .036, .11, .4); slab(-.13, .04, .12, .35); slab(.27, .036, .09, .4); slab(-.18, .034, .08, .35);
      wheel(.4, .055, .046, 16, ['#38d9a9', '#fff', '#4dabf7']); poly([[.34, 0], [.34, .012], [.46, .012], [.46, 0]], '#0b0f24'); quay(16, ['#ffcf7a', '#9fd0ff']);
    },
    paris() {
      hill(u * .015, u * .03, '#161a3a', 4);
      // the white church on the hill
      { const v = .37; poly([[v - .13, 0], [v - .06, .052], [v + .06, .052], [v + .13, 0]], '#12172f'); const C = '#d9dcf0'; poly([[v - .034, .05], [v - .034, .072], [v + .034, .072], [v + .034, .05]], '#aeb4d6'); for (const [a, w, h, t] of [[-.024, .008, .072, .02], [.024, .008, .072, .02], [0, .0145, .08, .038]]) { poly([[v + a - w * .85, .06], [v + a - w * .85, h], [v + a + w * .85, h], [v + a + w * .85, .06]], C); f.fillStyle = C; f.beginPath(); f.ellipse(X(v + a), Y(h), w * u, t * u, 0, Math.PI, 0); f.fill(); } glow(v, .085, .08, '#fff1d0', .4); }
      for (let x = -8; x < W;) { const w = u * (.04 + r() * .05), h = u * (.038 + r() * .022), v0 = (x - m) / u, w1 = w / u, h1 = h / u; poly([[v0, 0], [v0, h1], [v0 + .006, h1 + .012], [v0 + w1 - .006, h1 + .012], [v0 + w1, h1], [v0 + w1, 0]], r() < .5 ? '#11162f' : '#0d1228'); windows(v0, v0 + w1, 0, h1, .5, undefined, 0); if (r() < .6) poly([[v0 + w1 * .3, h1 + .01], [v0 + w1 * .3, h1 + .02], [v0 + w1 * .42, h1 + .02], [v0 + w1 * .42, h1 + .01]], '#0d1228'); x += w; }
      // the iron tower
      { const v = -.06, T = .33, side = (h) => .0025 + .062 * Math.max(0, 1 - h / T) ** 2.6 + .006 * (1 - h / T), G = '#ffc45e'; glow(v, .12, .24, '#ffb14a', .5); f.fillStyle = '#7a4d1c'; f.beginPath(); for (let i = 0; i <= 40; i++) f.lineTo(X(v - side(T * i / 40)), Y(T * i / 40)); for (let i = 40; i >= 0; i--) f.lineTo(X(v + side(T * i / 40)), Y(T * i / 40)); f.fill();
        f.fillStyle = '#0d1228'; f.beginPath(); f.ellipse(X(v), ground, .041 * u, .05 * u, 0, Math.PI, 0); f.fill(); f.beginPath(); f.moveTo(X(v - .017), Y(.066)); f.lineTo(X(v - .0085), Y(.112)); f.lineTo(X(v + .0085), Y(.112)); f.lineTo(X(v + .017), Y(.066)); f.fill();
        for (const s of [-1, 1]) line(Array.from({ length: 41 }, (_, i) => [v + s * side(T * i / 40), T * i / 40]), G, px * 1.2); for (let i = 0; i < 26; i++) { const h = T * (i / 26) ** 1.15, h2 = T * ((i + 1) / 26) ** 1.15; if (h > .115) { line([[v - side(h), h], [v + side(h2), h2]], G, 1, .8); line([[v + side(h), h], [v - side(h2), h2]], G, 1, .8); } else for (const s of [-1, 1]) { const inn = (q) => Math.max(.004, side(q) - .021 + q * .05); line([[v + s * side(h), h], [v + s * inn(h2), h2]], G, 1, .8); line([[v + s * inn(h), h], [v + s * side(h2), h2]], G, 1, .8); } }
        f.strokeStyle = G; f.lineWidth = px; f.beginPath(); f.ellipse(X(v), ground, .041 * u, .05 * u, 0, Math.PI, 0); f.stroke(); for (const [h, w] of [[.058, .036], [.114, .0205], [.296, .0062]]) poly([[v - w, h], [v - w, h + .0075], [v + w, h + .0075], [v + w, h]], '#ffd98a'); mast(v, T, T + .02, '#fff'); for (let i = 0; i < 46; i++) { const h = r() * T, q = side(h); dot(v + (r() * 2 - 1) * q, h, '#fff', px * .9); } }
      // the arch
      { const v = -.36, C = '#cdb98f'; poly([[v - .042, 0], [v - .042, .078], [v + .042, .078], [v + .042, 0]], C); poly([[v - .046, .064], [v - .046, .069], [v + .046, .069], [v + .046, .064]], '#e8d9b4'); f.fillStyle = '#1a1c38'; f.beginPath(); f.moveTo(X(v - .0135), ground); f.lineTo(X(v - .0135), Y(.036)); f.arc(X(v), Y(.036), .0135 * u, Math.PI, 0); f.lineTo(X(v + .0135), ground); f.fill(); for (const s of [-1, 1]) poly([[v + s * .02, .012], [v + s * .02, .034], [v + s * .035, .034], [v + s * .035, .012]], '#a8956e'); glow(v, .05, .09, '#ffd98a', .45); }
      trees(.013); quay(22, ['#ffcf7a']);
    },
    london() {
      fill(.03, .045, .24, '#121836');
      { const v = .2; poly([[v - .029, 0], [v - .003, .28], [v + .003, .272], [v + .029, 0]], '#22305f'); windows(v - .029, v + .029, 0, .24, .5, (h) => [v - .029 + h * .094, v + .029 - h * .094], .6); poly([[v, 0], [v - .001, .27], [v + .003, .272], [v + .029, 0]], 'rgba(170,200,255,.14)'); dot(v, .28, '#fff', px * 1.6); glow(v, .25, .06, '#bcd8ff', .5); }   // the glass spike
      { const v = .115; f.fillStyle = '#1a2650'; f.beginPath(); f.moveTo(X(v - .019), ground); f.bezierCurveTo(X(v - .031), Y(.09), X(v - .021), Y(.15), X(v), Y(.168)); f.bezierCurveTo(X(v + .021), Y(.15), X(v + .031), Y(.09), X(v + .019), ground); f.fill(); f.save(); f.clip(); for (let i = -8; i < 14; i++) { line([[v - .04, i * .02 - .04], [v + .04, i * .02 + .04]], '#6d86c8', 1, .7); line([[v + .04, i * .02 - .04], [v - .04, i * .02 + .04]], '#6d86c8', 1, .7); } f.restore(); }
      slab(.155, .028, .14, .4, '#0f1532'); slab(.075, .03, .12, .4); slab(.25, .034, .09, .4); slab(.03, .03, .09, .4);
      wheel(-.13, .102, .094, 24, ['#7fb4ff', '#c4dcff', '#a78bfa']); glow(-.13, .1, .13, '#6d8cff', .4);
      // the clock tower and the long building beside it
      { const v = -.3, C = '#c9a35c', q = '#8a6a34'; poly([[v - .19, 0], [v - .19, .05], [v - .015, .05], [v - .015, 0]], q); for (let a = -.186; a < -.018; a += .0115) { poly([[v + a, .05], [v + a + .0025, .064], [v + a + .005, .05]], q); line([[v + a + .0055, .008], [v + a + .0055, .044]], '#ffd98a', px * .9, .85); } poly([[v - .19, 0], [v - .19, .108], [v - .165, .108], [v - .165, 0]], q); for (const a of [-.19, -.165]) poly([[v + a - .002, .108], [v + a, .122], [v + a + .002, .108]], q);
        poly([[v - .0165, 0], [v - .0165, .165], [v + .0165, .165], [v + .0165, 0]], C); for (const a of [-.01, -.0033, .0033, .01]) line([[v + a, .006], [v + a, .122]], q, px); poly([[v - .0185, .128], [v - .0185, .167], [v + .0185, .167], [v + .0185, .128]], '#dcb870'); f.fillStyle = '#fffbe6'; f.beginPath(); f.arc(X(v), Y(.1475), .0135 * u, 0, TAU); f.fill(); line([[v, .1475], [v, .158]], '#222', px); line([[v, .1475], [v + .007, .1435]], '#222', px); poly([[v - .0185, .167], [v - .009, .19], [v - .009, .198], [v, .235], [v + .009, .198], [v + .009, .19], [v + .0185, .167]], '#5b6a52'); poly([[v - .008, .189], [v - .008, .197], [v + .008, .197], [v + .008, .189]], '#ffd98a'); mast(v, .235, .246, '#ffd98a'); glow(v, .148, .1, '#ffd98a', .5); }
      // the bridge that opens
      { const a = .33, c = .43, S = '#8fa0c8', B0 = '#5fa8dc'; poly([[.27, .026], [.27, .034], [.5, .034], [.5, .026]], B0); for (const [v, s] of [[a, -1], [c, 1]]) { line(Array.from({ length: 11 }, (_, i) => [v + s * .07 * i / 10, .034 + .056 * (1 - i / 10) ** 2]), B0, px * 1.6); for (let i = 1; i < 9; i++) line([[v + s * .07 * i / 10, .034 + .056 * (1 - i / 10) ** 2], [v + s * .07 * i / 10, .034]], B0, 1, .8); poly([[v - .016, 0], [v - .016, .108], [v + .016, .108], [v + .016, 0]], S); poly([[v - .007, .026], [v - .007, .052], [v, .061], [v + .007, .052], [v + .007, .026]], '#10152f'); for (const h of [.07, .086]) for (const q of [-.007, 0, .007]) dot(v + q, h, WARM, px * 1.4); poly([[v - .012, .108], [v, .142], [v + .012, .108]], '#6d7ca6'); for (const q of [-.0145, .0145]) poly([[v + q - .003, .106], [v + q, .126], [v + q + .003, .106]], '#aab9de'); glow(v, .08, .06, '#9fd0ff', .4); } poly([[a + .016, .086], [a + .016, .093], [c - .016, .093], [c - .016, .086]], B0); }
      quay();
    },
    sydney() {
      hill(u * .01, u * .035, '#141a3a', 4); fill(.03, .06, .22, '#111733', X(-.52) > 0 ? X(-.52) : 0, X(-.02)); 
      { const v = -.29; line([[v, 0], [v, .19]], '#d8b26a', px * 2.6); poly([[v - .013, .186], [v - .02, .196], [v - .02, .211], [v + .02, .211], [v + .02, .196], [v + .013, .186]], '#e9c06a'); for (let i = -3; i <= 3; i++) dot(v + i * .0052, .203, '#fff7d8', px); poly([[v - .012, .211], [v - .008, .222], [v + .008, .222], [v + .012, .211]], '#b88f45'); mast(v, .222, .27); glow(v, .2, .07, '#ffd98a', .5); }
      slab(-.24, .036, .155, .4); slab(-.34, .036, .14, .4); slab(-.195, .034, .17, .38, '#0f1533'); slab(-.39, .04, .11, .4); slab(-.15, .036, .125, .4); slab(-.435, .036, .13, .4); slab(-.11, .03, .09, .4);
      // the big arch bridge
      { const v = .27, w = .2, road = .052, S = '#7c88b4', top = (q) => .062 + .108 * (1 - q * q), low = (q) => .012 + .135 * (1 - q * q); const A = Array.from({ length: 31 }, (_, i) => i / 15 - 1); line(A.map((q) => [v + q * w * .94, top(q)]), S, px * 1.8); line(A.map((q) => [v + q * w * .94, low(q)]), S, px * 1.8); A.forEach((q, i) => { if (i % 2 === 0) { line([[v + q * w * .94, top(q)], [v + q * w * .94, low(q)]], S, 1); if (low(q) > road) line([[v + q * w * .94, low(q)], [v + q * w * .94, road]], S, 1, .7); } else { line([[v + q * w * .94, top(q)], [v + A[i + 1] * w * .94, low(A[i + 1])]], S, 1, .7); line([[v + q * w * .94, top(q)], [v + A[i - 1] * w * .94, low(A[i - 1])]], S, 1, .7); } }); poly([[v - .27, road - .007], [v - .27, road], [v + .27, road], [v + .27, road - .007]], '#68739f'); for (let q = -.26; q < .27; q += .015) dot(v + q, road + .003, WARM, px); for (const s of [-1, 1]) for (const e of [0, .022]) poly([[v + s * (w - .006 + e) - .008, 0], [v + s * (w - .006 + e) - .007, .092], [v + s * (w - .006 + e) + .007, .092], [v + s * (w - .006 + e) + .008, 0]], '#b9a98c'); dot(v, .173, '#ff5a4d', px * 1.5); glow(v, .1, .2, '#8fa8ff', .3); }
      // the white sails
      { const v = .0, sail = (x, h, w, d, c) => { f.fillStyle = c; f.beginPath(); f.moveTo(X(v + x), Y(.018)); f.quadraticCurveTo(X(v + x + d * w * .12), Y(.018 + h * .75), X(v + x + d * w), Y(.018 + h)); f.quadraticCurveTo(X(v + x + d * w * .92), Y(.018 + h * .42), X(v + x + d * w * .62), Y(.018)); f.fill(); }; glow(v, .05, .13, '#dfe8ff', .45); poly([[v - .095, 0], [v - .09, .02], [v + .09, .02], [v + .095, 0]], '#6b5a58'); for (let q = -.086; q < .09; q += .01) dot(v + q, .011, WARM, px); sail(.075, .034, .05, -1, '#aeb8dc'); sail(-.018, .085, .066, 1, '#cfd8f3'); sail(-.044, .072, .058, 1, '#e4eafc'); sail(-.07, .054, .05, 1, '#f7f9ff'); sail(-.018, .042, .04, -1, '#bcc6e6'); }
      quay(14);
    },

    // ---- places that aren't by the water (Dec 2026): what's below the line is drawn solid, so it covers the reflection ----
    ballpark() {
      // ⚾ a night game, seen from behind home plate: fireworks over center field
      const B = H - ground, edge = W / 2 / u, wall = ground + B * .07, HP = [W / 2, H - B * .13];
      const bleach = (vin, v1, top, slope) => { for (let h = .007; h < top; h += .0105) { const vi = vin(h); for (let v = Math.min(vi, v1) + .006; v < Math.max(vi, v1) - .004; v += .0075) if (r() < .3) dot(v, h, ['#fff', '#ffe9b0', '#bcd8ff', '#ffd0e8'][Math.floor(r() * 4)], px * (.6 + r() * .5)); } };
      // the bleachers out past the wall, all the way across, with the crowd's phone lights in them
      poly([[-edge - .05, 0], [-edge - .05, .036], [edge + .05, .036], [edge + .05, 0]], '#0e1230'); bleach(() => -edge, edge, .032);
      // the big upper decks on both sides
      for (const sd of [-1, 1]) {
        const v0 = sd * Math.max(.2, edge * .56), v1 = sd * (edge + .03), top = .21, inner = (h) => (h < .05 ? v0 + sd * .04 * h / .05 : v0 + sd * .04 + (v1 - v0 - sd * .04) * (h - .05) / (top - .05));
        poly([[v0, 0], [v0 + sd * .04, .05], [v1, top], [v1, 0]], '#0b0f26'); line([[v0 + sd * .04, .05], [v1, top]], '#4a5588', px * 1.6); bleach(inner, v1, top - .01);
        // a light tower on top of each deck, with its glow and its light falling on the field
        const lv = sd * Math.max(.24, edge * .8), lh = .05 + (top - .05) * Math.min(1, Math.abs(lv - v0 - sd * .04) / Math.max(.01, Math.abs(v1 - v0 - sd * .04)));
        line([[lv, lh], [lv, lh + .1]], '#59649a', px * 1.8); glow(lv, lh + .11, .2, '#fff3d6', .5);
        poly([[lv - .035, lh + .095], [lv - .035, lh + .125], [lv + .035, lh + .125], [lv + .035, lh + .095]], '#c9cbe0');
        for (let a = -.03; a < .031; a += .0085) for (const h of [.101, .112, .12]) dot(lv + a, h + lh, '#fffbea', px * 1.4);
        f.globalAlpha = .07; f.fillStyle = '#fff6dc'; f.beginPath(); f.moveTo(X(lv - .03), Y(lh + .1)); f.lineTo(X(lv + .03), Y(lh + .1)); f.lineTo(W / 2 - sd * W * .1, H); f.lineTo(W / 2 + sd * W * .35, H); f.fill(); f.globalAlpha = 1;
      }
      // the scoreboard in center field
      { const w = Math.min(.3, edge * .62); for (const sd of [-1, 1]) poly([[sd * w * .35 - .006, 0], [sd * w * .35 - .006, .08], [sd * w * .35 + .006, .08], [sd * w * .35 + .006, 0]], '#1a2048');
        poly([[-w / 2, .075], [-w / 2, .17], [w / 2, .17], [w / 2, .075]], '#141a3c'); poly([[-w / 2 + .008, .083], [-w / 2 + .008, .162], [w / 2 - .008, .162], [w / 2 - .008, .083]], '#05081a'); glow(0, .12, .2, '#6d8cff', .35);
        f.fillStyle = '#ffd43b'; f.textAlign = 'center'; f.textBaseline = 'middle'; f.font = `800 ${u * w * .1}px system-ui,sans-serif`; f.fillText('FIREWORK NIGHT', X(0), Y(.136), (w - .04) * u);
        for (let i = 0; i < 9; i++) for (const [h, c] of [[.106, '#ff6b6b'], [.094, '#9cc7ff']]) poly([[-w * .4 + i * w * .09, h - .004], [-w * .4 + i * w * .09, h + .004], [-w * .4 + i * w * .09 + w * .06, h + .004], [-w * .4 + i * w * .09 + w * .06, h - .004]], r() < .7 ? c : '#232a50'); }
      // the outfield wall, the grass in stripes, the dirt, the bases
      f.fillStyle = '#123a2c'; f.fillRect(0, ground, W, wall - ground + 1); f.fillStyle = '#ffd43b'; f.fillRect(0, ground, W, Math.max(1.5, u * .003));
      const grass = f.createLinearGradient(0, wall, 0, H); grass.addColorStop(0, '#1f6e3a'); grass.addColorStop(1, '#2f9a4e'); f.fillStyle = grass; f.fillRect(0, wall, W, H - wall);
      f.save(); f.beginPath(); f.rect(0, wall, W, H - wall); f.clip(); f.fillStyle = 'rgba(255,255,255,.07)'; for (let i = -14; i < 14; i += 2) { f.beginPath(); f.moveTo(HP[0], HP[1]); f.lineTo(HP[0] + i * W * .09, wall); f.lineTo(HP[0] + (i + 1) * W * .09, wall); f.fill(); }
      const rx = Math.min(W * .34, B * 2.2), ry = (HP[1] - wall) * .86; f.fillStyle = '#8f6140'; f.beginPath(); f.ellipse(HP[0], HP[1], rx, ry, 0, Math.PI, TAU); f.lineTo(HP[0] + rx * .2, H); f.lineTo(HP[0] - rx * .2, H); f.fill();
      const b1 = [HP[0] + rx * .6, HP[1] - ry * .42], b2 = [HP[0], HP[1] - ry * .8], b3 = [HP[0] - rx * .6, HP[1] - ry * .42], ins = (p, q = .8) => { const c = [HP[0], HP[1] - ry * .4]; return [c[0] + (p[0] - c[0]) * q, c[1] + (p[1] - c[1]) * q]; };
      f.fillStyle = '#2a8a46'; f.beginPath(); for (const p of [HP, b1, b2, b3].map((p) => ins(p))) f.lineTo(p[0], p[1]); f.fill();
      f.fillStyle = '#8f6140'; f.beginPath(); f.ellipse(HP[0], HP[1] - ry * .4, rx * .07, ry * .07, 0, 0, TAU); f.fill(); f.fillStyle = '#fff'; f.fillRect(HP[0] - rx * .018, HP[1] - ry * .41, rx * .036, Math.max(1, ry * .015));
      f.strokeStyle = 'rgba(255,255,255,.85)'; f.lineWidth = Math.max(1.2, u * .0025); for (const p of [b1, b3]) { const t = (HP[1] - wall) / (HP[1] - p[1]); f.beginPath(); f.moveTo(HP[0], HP[1]); f.lineTo(HP[0] + (p[0] - HP[0]) * t, wall); f.stroke(); }
      const base = (p, s2) => { f.fillStyle = '#fff'; f.beginPath(); f.moveTo(p[0], p[1] - s2 * .55); f.lineTo(p[0] + s2, p[1]); f.lineTo(p[0], p[1] + s2 * .55); f.lineTo(p[0] - s2, p[1]); f.fill(); }; const bs = Math.max(2.5, rx * .028); base(b1, bs); base(b2, bs * .85); base(b3, bs); base(HP, bs * 1.1);
      f.restore();
      // the people in the front rows
      f.fillStyle = '#05060f'; for (let x = -10; x < W + 10; x += B * (.07 + r() * .05)) { const rr = B * (.045 + r() * .02); f.beginPath(); f.arc(x, H - rr * .3, rr, 0, TAU); f.fill(); f.fillRect(x - rr * 1.4, H - rr * .2, rr * 2.8, rr); }
    },
    beach() {
      // 🏖️ the sea in the middle (it shows the fireworks), sand in front, palm trees, a lighthouse and a pier
      const B = H - ground, edge = W / 2 / u, shore = (x) => ground + B * (.52 + .05 * Math.sin(x / W * 5 + 1) + .02 * Math.sin(x / W * 17));
      { const v = -edge + .08; poly([[-edge - .05, 0], [-edge - .05, .045], [v - .04, .05], [v + .05, .03], [v + .14, 0]], '#0c1126'); poly([[v - .011, .045], [v - .007, .14], [v + .007, .14], [v + .011, .045]], '#e6e8f7'); for (const h of [.065, .1]) poly([[v - .0102, h], [v - .0094, h + .016], [v + .0094, h + .016], [v + .0102, h]], '#e0473a'); poly([[v - .011, .14], [v - .011, .155], [v + .011, .155], [v + .011, .14]], '#ffe9a8'); poly([[v - .013, .155], [v, .17], [v + .013, .155]], '#e0473a'); glow(v, .148, .12, '#ffe9a8', .55);
        { const g = b.createLinearGradient(X(v), 0, X(v + .7), 0); g.addColorStop(0, 'rgba(255,233,168,.16)'); g.addColorStop(1, 'rgba(255,233,168,0)'); b.fillStyle = g; b.beginPath(); b.moveTo(X(v), Y(.148)); b.lineTo(X(v + .7), Y(.21)); b.lineTo(X(v + .7), Y(.12)); b.fill(); } }
      { const v0 = Math.max(.12, edge * .4); poly([[v0, .012], [edge + .1, .012], [edge + .1, .02], [v0, .02]], '#1a1f40'); for (let v = v0; v < edge + .1; v += .022) { line([[v, 0], [v, .012]], '#1a1f40', px); dot(v, .026, WARM, px * 1.3); } poly([[v0 - .005, .02], [v0 - .005, .05], [v0 + .045, .05], [v0 + .045, .02]], '#20264a'); windows(v0, v0 + .04, .02, .05, .6); glow(v0 + .02, .04, .07, '#ffd98a', .4); }
      for (let i = 0; i < 8; i++) lamp(W * (.35 + r() * .6), ground - 2, WARM, 2);
      const sand = f.createLinearGradient(0, ground + B * .45, 0, H); sand.addColorStop(0, '#3b3150'); sand.addColorStop(1, '#1d1729'); f.fillStyle = sand; f.beginPath(); f.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) f.lineTo(x, shore(x)); f.lineTo(W, H); f.fill();
      for (const [dy, a] of [[0, .5], [-B * .05, .18], [-B * .11, .1]]) { f.strokeStyle = `rgba(220,235,255,${a})`; f.lineWidth = Math.max(1.2, u * .0024); f.beginPath(); for (let x = 0; x <= W + 8; x += 8) f.lineTo(x, shore(x) + dy - 2 + Math.sin(x * .05 + dy) * 1.5); f.stroke(); }
      // an umbrella and the lifeguard's chair on the sand
      const D = '#07091a', sx = W * .66, sy = H - B * .2; f.fillStyle = D; f.fillRect(sx - 1, sy - B * .32, Math.max(2, u * .004), B * .32); f.beginPath(); f.moveTo(sx - B * .2, sy - B * .3); f.quadraticCurveTo(sx, sy - B * .48, sx + B * .2, sy - B * .3); f.fill();
      const lx = W * .3, ly = H - B * .12; f.strokeStyle = D; f.lineWidth = Math.max(2, u * .005); f.beginPath(); f.moveTo(lx - B * .1, ly); f.lineTo(lx - B * .05, ly - B * .35); f.moveTo(lx + B * .1, ly); f.lineTo(lx + B * .05, ly - B * .35); f.moveTo(lx - B * .08, ly - B * .12); f.lineTo(lx + B * .08, ly - B * .12); f.stroke(); f.fillStyle = D; f.fillRect(lx - B * .08, ly - B * .42, B * .16, B * .08); f.fillRect(lx - B * .08, ly - B * .55, B * .02, B * .14); f.fillRect(lx + B * .06, ly - B * .55, B * .02, B * .14); f.fillRect(lx - B * .1, ly - B * .58, B * .2, B * .04);
      // palm trees at both sides
      const palm = (x0, lean, h) => { const tx = x0 + lean * u * .09, ty = ground - u * h; f.strokeStyle = D; f.lineCap = 'round'; f.lineWidth = Math.max(4, u * .014); f.beginPath(); f.moveTo(x0, H + 4); f.quadraticCurveTo(x0 + lean * u * .01, (H + ty) / 2, tx, ty); f.stroke(); f.lineWidth = Math.max(2, u * .007);
        for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + (i / 7 - .5) * Math.PI * 1.7 + lean * .2, L = u * (.075 + r() * .03), ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * .55 + L * .35; f.fillStyle = D; f.beginPath(); f.moveTo(tx, ty); f.quadraticCurveTo(tx + Math.cos(a) * L * .6, ty + Math.sin(a) * L * .6 - L * .18, ex, ey); f.quadraticCurveTo(tx + Math.cos(a) * L * .5, ty + Math.sin(a) * L * .5 - L * .02, tx, ty); f.fill(); } f.lineCap = 'butt'; };
      palm(W * .06, 1, .2); palm(W * .95, -1, .25); palm(W * .87, -.6, .14);
    },
    mountains() {
      // 🏔️ snowy mountains and a quiet lake, with a cabin and a moon
      { const mx = W * .8, my = ground * .2, mr = u * .032; const g = b.createRadialGradient(mx, my, 0, mx, my, mr * 5); g.addColorStop(0, 'rgba(255,246,220,.35)'); g.addColorStop(1, 'rgba(255,246,220,0)'); b.fillStyle = g; b.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10); b.fillStyle = '#fff6dc'; b.beginPath(); b.arc(mx, my, mr, 0, TAU); b.fill(); b.fillStyle = 'rgba(200,190,170,.35)'; for (const [a, c, q] of [[-.3, -.2, .25], [.35, .1, .18], [-.05, .4, .15]]) { b.beginPath(); b.arc(mx + a * mr, my + c * mr, q * mr, 0, TAU); b.fill(); } }
      const edge = W / 2 / u, range = (pts, col, snow) => { poly(pts, col); if (snow) for (let i = 1; i < pts.length - 1; i++) { const [v, h] = pts[i]; if (h > snow) { const d = (h - snow) * .9; poly([[v - d * .8, h - d], [v, h], [v + d * .7, h - d], [v + d * .25, h - d * .7], [v - d * .2, h - d * .85]], '#c6cfec'); } } };
      const P1 = [[-edge - .1, 0]]; for (let v = -edge - .1, i = 0; v < edge + .15; v += .07 + r() * .06, i++) P1.push([v, (i % 2 ? .07 : .15) + r() * .09]); P1.push([edge + .2, 0]); range(P1, '#2c3566', .13);
      const P2 = [[-edge - .1, 0]]; for (let v = -edge - .05, i = 0; v < edge + .15; v += .05 + r() * .05, i++) P2.push([v, (i % 2 ? .03 : .07) + r() * .04]); P2.push([edge + .2, 0]); range(P2, '#161d40', .085);
      // pine trees along the shore, thicker at the sides
      for (let x = -5; x < W + 5; x += u * (.008 + r() * .02)) { const side = Math.abs(x / W - .5) * 2, h = u * (.025 + r() * .05) * (.6 + side * .9), w = h * .38; f.fillStyle = '#04070f'; for (let j = 0; j < 4; j++) { const y = ground - h * (.08 + j * .23); f.beginPath(); f.moveTo(x - w * (.62 - j * .13), y); f.lineTo(x, y - h * .36); f.lineTo(x + w * (.62 - j * .13), y); f.fill(); } }
      { const v = -.16, w = .05; poly([[v - w / 2, 0], [v - w / 2, .026], [v + w / 2, .026], [v + w / 2, 0]], '#1c1426'); poly([[v - w / 2 - .008, .024], [v, .05], [v + w / 2 + .008, .024]], '#120d1c'); poly([[v + .012, .04], [v + .012, .056], [v + .02, .056], [v + .02, .033]], '#120d1c'); for (const a of [-.014, .008]) poly([[v + a, .008], [v + a, .018], [v + a + .009, .018], [v + a + .009, .008]], '#ffcf7a'); glow(v, .02, .05, '#ffcf7a', .45); lamp(X(v - .01), ground - 3, '#ffcf7a', 3); lamp(X(v + .012), ground - 3, '#ffcf7a', 3); }
      for (let i = 0; i < 4; i++) lamp(W * (.55 + r() * .4), ground - 2, '#ffcf7a', 1.6);
    },
    park() {
      // 🌳 a small town's park on the Fourth: people on blankets, a bandstand with lights, the town behind
      const B = H - ground, edge = W / 2 / u, D = '#060914';
      for (let v = -edge - .05; v < edge + .05;) { const w = .035 + r() * .045, h = .025 + r() * .035; poly([[v, 0], [v, h], [v + w / 2, h + .018], [v + w, h], [v + w, 0]], '#141a36'); windows(v, v + w, 0, h, .35, undefined, .1); v += w + .004; }
      { const v = edge * .45; poly([[v - .018, 0], [v - .018, .075], [v + .018, .075], [v + .018, 0]], '#1b2140'); poly([[v - .022, .075], [v, .17], [v + .022, .075]], '#1b2140'); line([[v, .17], [v, .19]], '#59649a', px); f.fillStyle = '#fff3cf'; f.beginPath(); f.arc(X(v), Y(.055), .008 * u, 0, TAU); f.fill(); glow(v, .06, .05, '#fff3cf', .4); }
      { const v = -edge * .5; for (const sd of [-1, 1]) line([[v + sd * .03, 0], [v + sd * .02, .09]], '#2a3160', px * 1.4); f.fillStyle = '#2a3160'; f.beginPath(); f.ellipse(X(v), Y(.11), .045 * u, .03 * u, 0, 0, TAU); f.fill(); poly([[v - .008, .14], [v, .155], [v + .008, .14]], '#2a3160'); }
      // big round trees at the sides
      for (const [vx, sz] of [[-edge + .02, 1], [-edge + .11, .8], [edge - .03, 1.1], [edge - .13, .75]]) { f.fillStyle = D; f.fillRect(X(vx) - u * .006, Y(.1 * sz), u * .012, .1 * sz * u + B); for (let i = 0; i < 9; i++) { f.beginPath(); f.arc(X(vx + (r() - .5) * .1 * sz), Y((.12 + r() * .09) * sz), u * .045 * sz * (.7 + r() * .5), 0, TAU); f.fill(); } }
      // the lawn, solid
      const lawn = f.createLinearGradient(0, ground, 0, H); lawn.addColorStop(0, '#0f2a1c'); lawn.addColorStop(1, '#07160e'); f.fillStyle = lawn; f.fillRect(0, ground, W, B + 1);
      // the bandstand with strings of lights, on the far side of the lawn
      { const v = Math.min(.14, edge * .3), w = .17, cols = ['#ff6b6b', '#ffd43b', '#4dabf7', '#69db7c', '#f783ac'];
        glow(v, .05, .12, '#ffd98a', .45); poly([[v - w / 2 - .01, 0], [v - w / 2, .012], [v + w / 2, .012], [v + w / 2 + .01, 0]], '#232a4c');
        poly([[v - w / 2 + .006, .012], [v - w / 2 + .006, .07], [v + w / 2 - .006, .07], [v + w / 2 - .006, .012]], 'rgba(255,214,140,.22)');
        for (let i = 0; i < 6; i++) { const a = v - w / 2 + .006 + i * (w - .012) / 5; poly([[a - .003, .012], [a - .003, .07], [a + .003, .07], [a + .003, .012]], '#2b3258'); }
        poly([[v - w / 2 - .012, .068], [v, .118], [v + w / 2 + .012, .068]], '#2b3258'); line([[v, .118], [v, .132]], '#59649a', px);
        for (let i = 0; i <= 12; i++) { const t = i / 12; dot(v - w / 2 - .012 + (w / 2 + .012) * t, .068 + .05 * t, cols[i % 5], px * 1.5); dot(v + w / 2 + .012 - (w / 2 + .012) * t, .068 + .05 * t, cols[(i + 2) % 5], px * 1.5); }
        const string = (v0, h0, v1, h1, sag) => { for (let i = 0; i <= 22; i++) { const t = i / 22; dot(v0 + (v1 - v0) * t, h0 + (h1 - h0) * t - sag * 4 * t * (1 - t), cols[i % 5], px * 1.4); } };
        string(v, .118, -edge - .02, .09, .03); string(v, .118, edge + .02, .09, .03); }
      // people sitting on blankets, watching
      const bl = ['#5c2b3f', '#24456b', '#4a3a1f', '#2f4d2f', '#4b2f5c'];
      for (let i = 0; i < 14; i++) { const x = W * (.04 + r() * .92), y = ground + B * (.4 + r() * .55), s2 = B * (.07 + (y - ground) / B * .1); f.fillStyle = bl[i % 5]; f.beginPath(); f.ellipse(x, y + s2 * .3, s2 * 1.6, s2 * .35, 0, 0, TAU); f.fill(); f.fillStyle = D; for (const dx of [-.5, .55]) { f.beginPath(); f.ellipse(x + dx * s2, y - s2 * .15, s2 * .32, s2 * .45, 0, 0, TAU); f.fill(); f.beginPath(); f.arc(x + dx * s2, y - s2 * .72, s2 * .22, 0, TAU); f.fill(); } }
      for (const v of [-edge * .3, edge * .2]) { line([[v, 0], [v, .05]], '#2a3160', px * 1.3); dot(v, .052, '#ffe6a8', px * 3); glow(v, .05, .04, '#ffe6a8', .5); }
    },
    farm() {
      // 🚜 a farm: a red barn, a silo, a windmill, a fence and a field with fireflies
      const B = H - ground, edge = W / 2 / u, D = '#070a18'; hill(u * .03, u * .07, '#141a38', 3); hill(u * .005, u * .03, '#0d1229', 5);
      { const v = -Math.min(.2, edge * .45), w = .1, R2 = '#5b1f27'; poly([[v - w / 2, 0], [v - w / 2, .055], [v - w * .32, .09], [v, .108], [v + w * .32, .09], [v + w / 2, .055], [v + w / 2, 0]], R2); line([[v - w / 2, .055], [v - w * .32, .09], [v, .108], [v + w * .32, .09], [v + w / 2, .055]], '#e9e3f5', px * 1.3);
        poly([[v - .018, 0], [v - .018, .04], [v + .018, .04], [v + .018, 0]], '#ffcf7a'); line([[v - .018, 0], [v + .018, .04]], R2, px * 1.4); line([[v + .018, 0], [v - .018, .04]], R2, px * 1.4); line([[v - .018, 0], [v - .018, .04], [v + .018, .04], [v + .018, 0]], '#e9e3f5', px); glow(v, .02, .07, '#ffcf7a', .45);
        poly([[v - .009, .065], [v - .009, .083], [v + .009, .083], [v + .009, .065]], '#ffcf7a');
        const sv = v + w / 2 + .025; poly([[sv - .016, 0], [sv - .016, .13], [sv + .016, .13], [sv + .016, 0]], '#3a4166'); f.fillStyle = '#4b5380'; f.beginPath(); f.ellipse(X(sv), Y(.13), .016 * u, .016 * u, 0, Math.PI, 0); f.fill(); for (let h = .02; h < .13; h += .02) line([[sv - .016, h], [sv + .016, h]], '#2a3050', 1); }
      { const v = Math.min(.28, edge * .6), T = .16; for (const sd of [-1, 1]) line([[v + sd * .025, 0], [v + sd * .004, T]], '#3d4675', px * 1.2); for (let h = .03; h < T; h += .03) { const q = .025 - .021 * h / T; line([[v - q, h], [v + q, h]], '#3d4675', 1); }
        f.strokeStyle = '#59649a'; f.lineWidth = Math.max(1, u * .002); f.beginPath(); f.arc(X(v), Y(T + .012), .035 * u, 0, TAU); f.stroke(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; f.beginPath(); f.moveTo(X(v), Y(T + .012)); f.lineTo(X(v) + Math.cos(a) * .035 * u, Y(T + .012) + Math.sin(a) * .035 * u); f.stroke(); } poly([[v + .004, T + .01], [v + .06, T + .02], [v + .06, T + .002]], '#3d4675'); }
      // the field, solid, with rows
      const fld = f.createLinearGradient(0, ground, 0, H); fld.addColorStop(0, '#16210f'); fld.addColorStop(1, '#0b1408'); f.fillStyle = fld; f.fillRect(0, ground, W, B + 1);
      f.strokeStyle = 'rgba(120,160,80,.22)'; f.lineWidth = Math.max(1, u * .002); for (let i = -20; i <= 20; i++) { f.beginPath(); f.moveTo(W / 2 + i * W * .012, ground); f.lineTo(W / 2 + i * W * .16, H); f.stroke(); }
      // the fence and round hay bales
      f.fillStyle = '#2a2240'; const fy = ground + B * .22; for (let x = W * .02; x < W; x += W * .07) f.fillRect(x, fy - B * .14, Math.max(2, u * .005), B * .16); f.fillRect(0, fy - B * .12, W, Math.max(1.5, u * .003)); f.fillRect(0, fy - B * .05, W, Math.max(1.5, u * .003));
      for (const [x, y, s2] of [[.72, .55, .14], [.84, .62, .17], [.12, .7, .19]]) { f.fillStyle = '#3a3020'; f.beginPath(); f.ellipse(W * x, ground + B * y, B * s2 * 1.1, B * s2, 0, 0, TAU); f.fill(); f.strokeStyle = '#5a4a2e'; f.beginPath(); f.ellipse(W * x - B * s2 * .4, ground + B * y, B * s2 * .45, B * s2 * .8, 0, 0, TAU); f.stroke(); }
      for (let i = 0; i < 30; i++) { const x = W * r(), y = ground + B * (.05 + r() * .85); f.globalAlpha = .5 + r() * .5; f.fillStyle = '#e6ff7a'; f.beginPath(); f.arc(x, y, Math.max(1.2, u * .0025), 0, TAU); f.fill(); f.globalAlpha = .15; f.beginPath(); f.arc(x, y, u * .009, 0, TAU); f.fill(); } f.globalAlpha = 1;
    },
    castle() {
      // 🏰 a storybook castle on a hill, over a lake
      const edge = W / 2 / u; hill(u * .01, u * .04, '#141a3a', 4);
      poly([[-.32, 0], [-.18, .05], [-.1, .065], [.1, .065], [.18, .05], [.32, 0]], '#10152f');
      const S = '#3a3d66', L = '#4b4f80', T = '#7a4fd0', wall = (v0, v1, h0, h1) => { poly([[v0, h0], [v0, h1], [v1, h1], [v1, h0]], S); for (let v = v0; v < v1 - .004; v += .009) poly([[v, h1], [v, h1 + .007], [v + .005, h1 + .007], [v + .005, h1]], S); };
      const tower = (v, w, h0, h1, roof) => { poly([[v - w / 2, h0], [v - w / 2, h1], [v + w / 2, h1], [v + w / 2, h0]], L); poly([[v - w / 2 - .004, h1], [v, h1 + roof], [v + w / 2 + .004, h1]], T); line([[v, h1 + roof], [v, h1 + roof + .02]], '#9aa3d6', 1); poly([[v, h1 + roof + .02], [v + .012, h1 + roof + .016], [v, h1 + roof + .012]], '#ff6b6b'); for (let h = h0 + .02; h < h1 - .01; h += .028) poly([[v - .0035, h], [v - .0035, h + .011], [v + .0035, h + .011], [v + .0035, h]], r() < .8 ? '#ffd98a' : '#2a2d50'); };
      glow(0, .14, .25, '#a07cff', .3); wall(-.14, .14, .065, .12);
      tower(-.14, .036, .065, .17, .055); tower(.14, .036, .065, .17, .055); tower(-.07, .032, .1, .2, .05); tower(.07, .032, .1, .2, .05); tower(0, .05, .1, .25, .08);
      f.fillStyle = '#1a1030'; f.beginPath(); f.moveTo(X(-.016), Y(.065)); f.lineTo(X(-.016), Y(.09)); f.arc(X(0), Y(.09), .016 * u, Math.PI, 0); f.lineTo(X(.016), Y(.065)); f.fill(); poly([[-.012, .065], [-.012, .068], [.012, .068], [.012, .065]], '#ffd98a');
      for (let v = -.12; v < .12; v += .022) if (Math.abs(v) > .03) poly([[v, .085], [v, .097], [v + .006, .097], [v + .006, .085]], r() < .7 ? '#ffd98a' : '#2a2d50');
      trees(.03); for (let i = 0; i < 6; i++) lamp(X((r() - .5) * .3), ground - 3, '#ffd98a', 2); quay(6, ['#ffd98a']);
    },
  };
  paint[name]();
  const mist = f.createLinearGradient(0, ground - u * .02, 0, ground + u * .012); mist.addColorStop(0, 'rgba(120,140,200,0)'); mist.addColorStop(.7, 'rgba(120,140,200,.16)'); mist.addColorStop(1, 'rgba(120,140,200,0)'); f.fillStyle = mist; f.fillRect(0, ground - u * .02, W, u * .032);
  return { back, front };
}
// little pictures of all of them, for choosing one
const pics = {}; export const placePic = (k) => (pics[k] ||= (() => { const { back, front } = paintScene(k, 300, 300, 274), c = cv(300, 180), x = c.getContext('2d'); for (const l of [back, front]) x.drawImage(l, 0, -112); return c.toDataURL('image/jpeg', .85); })());
