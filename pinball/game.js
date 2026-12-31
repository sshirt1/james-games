// 🕹️ Pinball: drawing, touch and keys, sounds, the start screen and saves. The table and rules are in engine.js, the looks in themes.js.
import { Pinball, TABLE, W, H, R, LANE_X, PLUNGER_Y, PULL, mission } from './engine.js';
import { THEMES, themeOf, rankOf } from './themes.js';
import { $, esc, box, toast, confetti } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';

// ---------------------------------------------------------------- saves: best score per theme, games played, the top 10
// The Leaderboard and medals read this save (supabase/pinball.sql): keep best, games, good and missions as they are.
const empty = () => ({ best: {}, games: 0, good: 0, missions: 0, top: [], t: 0 });   // good: games with 3 missions or more (the Leaderboard's wins)
function merge(a, b) {
  const o = empty(); for (const x of [a, b]) {
    for (const [k, v] of Object.entries(x?.best || {})) if (Number.isFinite(v)) o.best[k] = Math.max(o.best[k] || 0, v);
    o.games = Math.max(o.games, +x?.games || 0); o.good = Math.max(o.good, +x?.good || 0); o.missions = Math.max(o.missions, +x?.missions || 0); o.t = Math.max(o.t, +x?.t || 0);
  }
  const seen = new Set(); o.top = [...(a?.top || []), ...(b?.top || [])].filter((r) => Array.isArray(r) && Number.isFinite(r[0]) && !seen.has(r[2]) && seen.add(r[2])).sort((x, y) => y[0] - x[0]).slice(0, 10);
  return o;
}
const save = smallSave({ game: 'pinball', key: 'pinball.v1', empty, merge, changed: () => { if (!G) menu(); } });
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('pinball.' + k); localStorage.setItem('pinball.' + k, v); } catch (e) { return null; } };
let theme = themeOf(pref('theme')), muted = pref('mute') === '1';

// ---------------------------------------------------------------- sound: little tones from each theme's own notes
let ac = null;
function tone(f, d = .08, o = {}) {
  if (muted) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {});
    const s = theme.snd, t = ac.currentTime + (o.wait || 0), g = ac.createGain(), v = (o.v ?? 1) * s.vol, osc = ac.createOscillator();
    osc.type = o.wave || s.wave; osc.frequency.setValueAtTime(f, t); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d);
    if (o.wobble) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 18; lg.gain.value = f * .04; l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + d); }
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + d); osc.connect(g).connect(ac.destination); osc.start(t); osc.stop(t + d + .02);
  } catch (e) { /* no sound here */ }
}
// iPhones only let sound start inside a tap, and the table's sounds play from the animation, so every tap wakes it up
function unlock() { if (muted) return; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); } catch (e) { /* no sound */ } }
const N = (i) => theme.snd.notes[i % 6];
const arp = (n = 6, gap = .07) => { for (let i = 0; i < n; i++) tone(N(i), .14, { wait: i * gap }); };
const whistle = () => tone(2200, .35, { wave: 'sine', wobble: true, v: .5 });

// ---------------------------------------------------------------- the canvas
const cv = $('cv'), ctx = cv.getContext('2d'), stage = $('stage');
let dpr = 1, sc = 1, ox = 0, oy = 0, bgLayer = null, layerFor = '', emo = {};
function fit() {
  const r = stage.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
  sc = Math.min(r.width / W, r.height / H); ox = (r.width - W * sc) / 2; oy = r.height - H * sc;   // the table sits at the bottom, near the thumbs layerFor = ''; spot();
}
new ResizeObserver(fit).observe(stage);
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
function emoji(e, px) {   // an emoji drawn once into its own little canvas (drawing text every frame is slow on phones)
  const k = e + px; if (emo[k]) return emo[k]; const c = document.createElement('canvas'), s = Math.ceil(px * 1.3); c.width = c.height = s;
  const x = c.getContext('2d'); x.font = `${px}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, s / 2, s / 2 + px * .06);
  return (emo[k] = c);
}
function drawEmoji(c, e, x, y, size) { const px = Math.round(size * sc * dpr), im = emoji(e, px), s = im.width / (sc * dpr); c.drawImage(im, x - s / 2, y - s / 2, s, s); }
function tablePath(c) { c.beginPath(); c.moveTo(12, H); c.lineTo(12, 200); c.arc(200, 200, 188, Math.PI, 0); c.lineTo(388, H); c.closePath(); }
function line(c, s, w, col) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(s.ax, s.ay); c.lineTo(s.bx, s.by); c.stroke(); }

// what stays still: drawn once for each theme and size
function layer() {
  const key = theme.id + cv.width + 'x' + cv.height; if (layerFor === key) return bgLayer; layerFor = key; emo = {};
  bgLayer ||= document.createElement('canvas'); bgLayer.width = cv.width; bgLayer.height = cv.height; const c = bgLayer.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, cv.height); g.addColorStop(0, theme.bg[0]); g.addColorStop(1, theme.bg[1]); c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height);
  c.setTransform(sc * dpr, 0, 0, sc * dpr, ox * dpr, oy * dpr);
  c.save(); tablePath(c); const f = c.createLinearGradient(0, 0, 0, H); f.addColorStop(0, theme.field[0]); f.addColorStop(1, theme.field[1]); c.fillStyle = f; c.fill(); c.clip();
  deco(c); c.fillStyle = 'rgba(0,0,0,.28)';
  c.beginPath(); c.moveTo(12, 540); c.lineTo(90, 622); c.lineTo(90, H); c.lineTo(12, H); c.fill();
  c.beginPath(); c.moveTo(LANE_X, 540); c.lineTo(274, 622); c.lineTo(274, H); c.lineTo(LANE_X, H); c.fill();
  c.fillRect(LANE_X, 252, 388 - LANE_X, H);
  c.restore();
  if (ox > 150) {   // a wide screen: say which side does what, out beside the table
    c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = theme.ink; c.globalAlpha = .6; c.textAlign = 'center'; c.font = '600 20px Fredoka, system-ui, sans-serif';
    const y = oy + 600 * sc, L = ox / 2, Rx = ox + W * sc + ox / 2;
    c.fillText('👈 Tap this side', L, y); c.fillText('to flip left', L, y + 26); c.fillText('Tap this side 👉', Rx, y); c.fillText('to flip right', Rx, y + 26);
    c.font = '600 16px Fredoka, system-ui, sans-serif'; c.fillText('⌨️ ← → or Z M', L, y + 66); c.fillText('🚀 Hold, then let go to launch', Rx, y + 66); c.restore();
    c.setTransform(sc * dpr, 0, 0, sc * dpr, ox * dpr, oy * dpr);
  }
  // the hint under the lane: how to launch
  c.fillStyle = theme.ink; c.globalAlpha = .55; c.font = '600 11px Fredoka, system-ui, sans-serif'; c.textAlign = 'center';
  c.fillText('hold, then', 313, 676); c.fillText('let go 🚀', 313, 690); c.globalAlpha = 1;
  for (const s of TABLE.walls) if (s.k !== 'sling') line(c, s, s.k === 'post' ? 7 : 5, theme.wall);
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(TABLE.hole.x, TABLE.hole.y, TABLE.hole.r + 4, 0, 7); c.fill();
  c.strokeStyle = theme.wall; c.lineWidth = 2.5; c.beginPath(); c.arc(TABLE.hole.x, TABLE.hole.y, TABLE.hole.r + 4, 0, 7); c.stroke();
  
  return bgLayer;
}
function deco(c) {
  const r = rnd(7), t = theme.deco;
  if (t === 'stars') {
    for (let i = 0; i < 110; i++) { c.globalAlpha = .3 + r() * .7; c.fillStyle = i % 9 ? '#fff' : '#ffd43b'; const s = r() * 1.8 + .5; c.fillRect(r() * W, r() * H, s, s); }
    c.globalAlpha = .18; c.fillStyle = '#b197fc'; c.beginPath(); c.arc(300, 500, 50, 0, 7); c.fill(); c.strokeStyle = '#d0bfff'; c.lineWidth = 6; c.beginPath(); c.ellipse(300, 500, 82, 18, -.3, 0, 7); c.stroke();
    c.fillStyle = '#ffec99'; c.beginPath(); c.arc(80, 150, 26, 0, 7); c.fill(); c.fillStyle = theme.field[0]; c.beginPath(); c.arc(92, 142, 24, 0, 7); c.fill();
  } else if (t === 'field') {
    for (let y = 0; y < H; y += 46) { c.globalAlpha = .12; c.fillStyle = '#fff'; c.fillRect(0, y, W, 23); }
    c.globalAlpha = .4; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(182, 400, 58, 0, 7); c.stroke(); c.beginPath(); c.moveTo(12, 400); c.lineTo(LANE_X, 400); c.stroke();
    c.strokeRect(110, 130, 144, 64); c.beginPath(); c.arc(182, 400, 4, 0, 7); c.fillStyle = '#fff'; c.fill();
  } else if (t === 'jungle') {
    const leaf = (x, y, a, s, col) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, 40 * s, 14 * s, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-36 * s, 0); c.lineTo(36 * s, 0); c.stroke(); c.restore(); };
    for (let i = 0; i < 26; i++) { c.globalAlpha = .35 + r() * .3; leaf(r() * W, r() * H, r() * 6, .6 + r() * .9, i % 2 ? '#2f9e44' : '#5c940d'); }
    c.globalAlpha = .8; for (let i = 0; i < 18; i++) { c.fillStyle = ['#ff8787', '#ffd43b', '#e599f7'][i % 3]; c.beginPath(); c.arc(r() * W, r() * H, 3 + r() * 3, 0, 7); c.fill(); }
  } else if (t === 'bubbles') {
    c.strokeStyle = '#c5f6fa'; for (let i = 0; i < 60; i++) { c.globalAlpha = .15 + r() * .35; c.lineWidth = 1.5; c.beginPath(); c.arc(r() * W, r() * H, 2 + r() * 9, 0, 7); c.stroke(); }
    c.globalAlpha = .35; c.strokeStyle = '#38d9a9'; c.lineWidth = 6; for (const x0 of [40, 70, 300, 330]) { c.beginPath(); c.moveTo(x0, H); for (let y = H; y > 470; y -= 10) c.lineTo(x0 + Math.sin(y / 18) * 8, y); c.stroke(); }
    c.fillStyle = '#ffe8cc'; c.globalAlpha = .25; c.beginPath(); c.ellipse(182, 742, 200, 40, 0, 0, 7); c.fill();
  } else if (t === 'sprinkles') {
    const C = ['#fff', '#ffd43b', '#74c0fc', '#8ce99a', '#b197fc', '#ff8787'];
    for (let i = 0; i < 150; i++) { c.save(); c.globalAlpha = .7; c.translate(r() * W, r() * H); c.rotate(r() * 6); c.fillStyle = C[i % 6]; c.fillRect(-4, -1.3, 8, 2.6); c.restore(); }
    c.globalAlpha = .85; c.fillStyle = '#fff0f6'; c.beginPath(); c.moveTo(12, 200); for (let x = 12; x <= 388; x += 24) c.arc(x + 12, 70 + Math.sin(x) * 6, 12, Math.PI, 0, true); c.lineTo(388, 0); c.lineTo(12, 0); c.fill();
  }
  c.globalAlpha = 1;
}

// ---------------------------------------------------------------- one frame
let G = null, raf = 0, last = 0, paused = false, flash = {}, sparks = [], pops = [], msg = { t: '', until: 0 }, coach = null, tip = null;
const now = () => performance.now() / 1000;
function say(t, secs = 1.8) { msg = { t, until: now() + secs }; }
function frame() {
  raf = requestAnimationFrame(frame); const ts = performance.now(), dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
  if (G && !paused && !document.hidden && !$('dlg').open) { for (const e of G.step(dt)) evt(e); if (G.practice) lesson(); }
  draw(dt);
}
function draw(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer(), 0, 0); if (!G) return;
  ctx.setTransform(sc * dpr, 0, 0, sc * dpr, ox * dpr, oy * dpr); const T = G.T, t = now();
  // slingshots
  for (const s of T.walls) if (s.k === 'sling') {
    const lit = (flash['s' + s.side] || 0) > t, A = [s.ax, s.ay], C = [s.bx, s.by], B = s.side ? [316, 534] : [48, 534];
    ctx.fillStyle = lit ? '#fff' : theme.sling; ctx.beginPath(); ctx.moveTo(...A); ctx.lineTo(...B); ctx.lineTo(...C); ctx.closePath(); ctx.fill();
    line(ctx, s, 6, lit ? theme.lane : theme.wall);
  }
  // top lanes
  for (const l of T.lanes) { const on = G.lanesLit[l.i]; ctx.beginPath(); ctx.arc(l.x, l.y, 9, 0, 7); ctx.fillStyle = on ? theme.lane : 'rgba(255,255,255,.12)'; ctx.fill(); ctx.strokeStyle = theme.lane; ctx.lineWidth = 2; ctx.stroke(); }
  // letter targets
  ctx.font = '700 15px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const s of T.targets) {
    const on = G.letters[s.i], hit = (flash['t' + s.i] || 0) > t, x = s.ax, lx = s.i < 3 ? 47 : 317;
    ctx.fillStyle = hit ? '#fff' : on ? theme.targetColor : 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.roundRect(x - 5, s.ay - 4, 10, s.by - s.ay + 8, 5); ctx.fill();
    ctx.fillStyle = on ? theme.targetColor : 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(lx, (s.ay + s.by) / 2, 10, 0, 7); ctx.fill();
    ctx.fillStyle = on ? '#1b1b1b' : 'rgba(255,255,255,.55)'; ctx.fillText(theme.word[s.i], lx, (s.ay + s.by) / 2 + 1);
  }
  // the hole
  const held = T.balls.some((b) => b.held > 0); drawEmoji(ctx, theme.hole[0], TABLE.hole.x, TABLE.hole.y - (held ? 0 : 1), held ? 30 + Math.sin(t * 20) * 3 : 24);
  // bumpers
  for (const c of T.bumpers) {
    const f = Math.max(0, (flash['b' + c.i] || 0) - t) / .14, r = c.r * (1 + f * .14), [e, col] = theme.bumpers[c.i];
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(c.x + 3, c.y + 4, r, 0, 7); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = f > 0 ? '#fff' : theme.wall; ctx.stroke();
    drawEmoji(ctx, e, c.x, c.y, 28 * (1 + f * .15));
  }
  // the plunger
  const py = T.plungerY; ctx.strokeStyle = '#adb5bd'; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i <= 8; i++) ctx.lineTo(i % 2 ? 360 : 380, py + 6 + i * (H - py - 6) / 8); ctx.stroke();
  ctx.fillStyle = theme.lane; ctx.fillRect(LANE_X + 3, py - 1, 388 - LANE_X - 6, 8);
  if (G.ready) {   // a pulsing arrow says "launch me"
    const a = .5 + Math.sin(t * 6) * .4; ctx.globalAlpha = a; ctx.fillStyle = theme.lane; ctx.beginPath(); ctx.moveTo(370, 560); ctx.lineTo(380, 580); ctx.lineTo(360, 580); ctx.fill(); ctx.globalAlpha = 1;
    if (G.plunging) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(LANE_X + 8, 600, 20, 80); ctx.fillStyle = G.charge > .8 ? '#ff6b6b' : theme.lane; ctx.fillRect(LANE_X + 8, 680 - 80 * G.charge, 20, 80 * G.charge); }
  }
  // the ball save
  if (G.saving && !G.practice) { ctx.globalAlpha = .45 + Math.sin(t * 8) * .35; drawEmoji(ctx, '🛡️', 182, 706, 22); ctx.globalAlpha = 1; }
  // flippers
  for (const f of T.flippers) {
    const [x1, y1, x2, y2] = T.flipperEnds(f), a = Math.atan2(y2 - y1, x2 - x1), r1 = 10, r2 = 6, nx = -Math.sin(a), ny = Math.cos(a);
    ctx.fillStyle = theme.flip; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1 + nx * r1, y1 + ny * r1); ctx.lineTo(x2 + nx * r2, y2 + ny * r2); ctx.arc(x2, y2, r2, a + Math.PI / 2, a - Math.PI / 2, true); ctx.lineTo(x1 - nx * r1, y1 - ny * r1); ctx.arc(x1, y1, r1, a - Math.PI / 2, a + Math.PI / 2, true); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x1, y1, 3, 0, 7); ctx.fill();
  }
  // balls
  for (const b of T.balls) { if (b.held > 0) continue; const g = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, R); g.addColorStop(0, theme.ball[0]); g.addColorStop(1, theme.ball[1]); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(b.x + 2, b.y + 3, R, 0, 7); ctx.fill(); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fill(); }
  // sparkles and points
  sparks = sparks.filter((p) => (p.life -= dt) > 0); for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.c; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
  pops = pops.filter((p) => (p.life -= dt) > 0); ctx.font = '700 14px Fredoka, system-ui, sans-serif';
  for (const p of pops) { p.y -= 30 * dt; ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = '#000'; ctx.fillText(p.t, p.x + 1, p.y + 1); ctx.fillStyle = '#fff'; ctx.fillText(p.t, p.x, p.y); }
  ctx.globalAlpha = 1;
  // the middle of the table: the mission, and what just happened
  ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.beginPath(); ctx.roundRect(70, 366, 224, msg.until > t ? 70 : 46, 14); ctx.fill();
  ctx.fillStyle = theme.ink; ctx.font = '600 12px Fredoka, system-ui, sans-serif'; ctx.fillText(G.practice ? '🎓 Practice' : `🎖️ ${rankOf(theme, G.done)}`, 182, 380);
  const m = G.m; ctx.font = '700 13px Fredoka, system-ui, sans-serif'; ctx.fillStyle = theme.lane; fitText(`🎯 ${theme.missions[m.k](m.n)}${m.n > 1 ? `  ${G.prog}/${m.n}` : ''}`, 182, 398, 214);
  if (msg.until > t) { ctx.font = '700 16px Fredoka, system-ui, sans-serif'; ctx.fillStyle = '#fff'; fitText(msg.t, 182, 422, 214); }
}
function fitText(s, x, y, w) { const m = ctx.measureText(s).width; if (m > w) { ctx.save(); ctx.translate(x, y); ctx.scale(w / m, 1); ctx.fillText(s, 0, 0); ctx.restore(); } else ctx.fillText(s, x, y); }
function burst(x, y, n = 8, c = theme.lane) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 60 + Math.random() * 140; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .35 + Math.random() * .3, c: i % 2 ? c : '#fff' }); } if (sparks.length > 160) sparks.splice(0, sparks.length - 160); }

// ---------------------------------------------------------------- what happened on the table
function evt(e) {
  if (window.pinball && !['points', 'wall'].includes(e.k)) window.pinball.log.push(G.t.toFixed(2) + ' ' + e.k);
  const t = now(), s = theme.say;
  switch (e.k) {
    case 'points': if (pops.length < 8) pops.push({ t: '+' + e.n.toLocaleString(), x: e.x, y: e.y - 14, life: .8 }); break;
    case 'bumper': flash['b' + e.i] = t + .14; tone(N(2 + e.i), .09, { v: .9 }); burst(TABLE.bumpers[e.i].x, TABLE.bumpers[e.i].y, 6, theme.bumpers[e.i][1]); navigator.vibrate?.(8); break;
    case 'sling': flash['s' + e.side] = t + .1; tone(N(1), .06, { v: .7 }); break;
    case 'target': flash['t' + e.i] = t + .2; tone(N(3), .1); burst(e.ball.x, e.ball.y, 6); break;
    case 'lane': tone(N(4), .12); burst(TABLE.lanes[e.i].x, TABLE.lanes[e.i].y, 6); break;
    case 'mult': say(s.mult(e.mult)); arp(4, .05); break;
    case 'word': say(s.word); arp(6, .06); confetti(30); break;
    case 'hole': say(s.hole, 1.4); tone(N(3), .5, { to: N(0) / 2 }); burst(TABLE.hole.x, TABLE.hole.y, 12); break;
    case 'eject': tone(N(0), .25, { to: N(5) }); break;
    case 'loop': say(s.loop, 1.4); tone(N(2), .3, { to: N(5) }); break;
    case 'mission': say(`🎉 You’re a ${rankOf(theme, e.done)}! +${e.bonus.toLocaleString()}`, 2.6); arp(6, .08); if (theme.snd.whistle) whistle(); confetti(40); break;
    case 'multi': setTimeout(() => say(s.multi, 2.2), 1500); break;
    case 'extra': setTimeout(() => say(s.extra, 2), 3000); break;
    case 'launch': tone(140, .35, { to: 700, wave: 'sawtooth', v: .5 }); if (!G.practice && G.ball === 1 && G.flips === 0 && G.score === 0) say(s.launch, 1.2); break;
    case 'save': say(s.save); tone(N(4), .15); tone(N(5), .2, { wait: .12 }); break;
    case 'drain': say(s.drain); tone(N(2), .5, { to: 60, v: .8 }); if (theme.snd.whistle) whistle(); break;
    case 'ball': setTimeout(() => say(s.ball(e.ball), 2), 700); break;
    case 'nudge': say(s.nudge, 1.2); break;
    case 'flip': tone(90, .04, { wave: 'square', v: .35 }); break;
    case 'wall': if (e.hit > 300) tone(160 + Math.random() * 40, .03, { wave: 'square', v: .15 }); break;
    case 'flipperHit': tone(70, .05, { wave: 'square', v: .4 }); break;
    case 'over': setTimeout(gameOver, 900); break;
  }
  hud();
}
function hud() {
  if (!G) return; const left = Math.max(0, G.balls - G.ball + 1);
  $('hud').innerHTML = `<span class="sc">${G.score.toLocaleString()}</span><span title="Balls left">${'🔵'.repeat(Math.min(5, left)) || '–'}</span>${G.mult > 1 ? `<span class="mx">×${G.mult}</span>` : ''}`;
}

// ---------------------------------------------------------------- touch and keys
const touches = new Map();   // pointer → 'L', 'R' or 'P' (the plunger)
function press(side, on, id) {
  if (!G) return;
  if (on) { const what = side === 1 && G.ready ? 'P' : side ? 'R' : 'L'; touches.set(id, what); if (what === 'P') G.plunge(true); else G.flip(side, true); }
  else { const what = touches.get(id); touches.delete(id); if (what === 'P') G.plunge(false); else if (what && ![...touches.values()].includes(what)) G.flip(what === 'R' ? 1 : 0, false); }
  if (G.practice) lesson();
}
stage.addEventListener('pointerdown', (e) => { if (!G || paused) return; e.preventDefault(); unlock(); const r = stage.getBoundingClientRect(); press(e.clientX - r.left < r.width / 2 ? 0 : 1, true, e.pointerId); });
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(k, (e) => press(0, false, e.pointerId));
stage.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
const KEYS = { ArrowLeft: 0, KeyZ: 0, KeyA: 0, ShiftLeft: 0, ArrowRight: 1, KeyM: 1, KeyL: 1, Slash: 1, ShiftRight: 1, Space: 1, Enter: 1, ArrowDown: 1 };
addEventListener('keydown', (e) => {
  if (!G || $('dlg').open || e.metaKey || e.ctrlKey) return;
  if (e.code === 'Escape' || e.code === 'KeyP') return pause();
  const side = KEYS[e.code]; if (side == null) return; e.preventDefault(); if (e.repeat) return; unlock();
  const plungeKey = ['Space', 'Enter', 'ArrowDown'].includes(e.code); if (plungeKey && !G.ready) return;
  press(side, true, 'k' + e.code);
});
addEventListener('keyup', (e) => { if (KEYS[e.code] != null) press(0, false, 'k' + e.code); });
addEventListener('blur', () => { for (const id of [...touches.keys()]) press(0, false, id); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G && !G.over && !G.practice) pause(); });

// ---------------------------------------------------------------- games
function start(practice = false) {
  for (const id of [...touches.keys()]) touches.delete(id);
  G = new Pinball({ practice }); paused = false; sparks = []; pops = []; msg = { t: '', until: 0 }; tip = null;
  $('start').hidden = true; $('title').textContent = `${theme.e} ${theme.name}`; hud(); say(practice ? '🎓 Practice table' : theme.say.ball(1), 2);
  document.documentElement.style.setProperty('--bar', theme.bg[0]); spot();
  if (!practice) window.jgUsage?.start();
}
function pause() {
  if (!G || G.over || paused) return; if (G.practice) return coach.exit(); paused = true; for (const id of [...touches.keys()]) press(0, false, id);
  box(`<h2>⏸️ Paused</h2><p>Score: <b>${G.score.toLocaleString()}</b></p>`, [['▶️ Keep playing', () => { paused = false; }, 'go'], ['🔁 Start over', () => start()], ['☰ Leave this game', menu]]);
}
function gameOver() {
  if (!G || !G.over) return; const g = G, d = save.data, was = d.best[theme.id] || 0, best = g.score > was && g.score > 0;
  d.best[theme.id] = Math.max(was, g.score); d.games++; d.missions += g.done; if (g.done >= 3) d.good++; d.t = Date.now(); d.top = merge(d, { top: [[g.score, theme.id, Date.now()]] }).top; save.put();
  if (best) confetti(70);
  box(`<div style="font-size:54px">${best ? '🏆' : theme.e}</div><h2>${best ? 'New best!' : 'Game over'}</h2><p style="font-size:34px;margin:4px 0"><b>${g.score.toLocaleString()}</b></p>
    <p>🎖️ ${rankOf(theme, g.done)} · ${g.done} mission${g.done === 1 ? '' : 's'}</p>${best || !was ? '' : `<p>Your best in ${esc(theme.name)}: ${was.toLocaleString()}</p>`}
    ${save.user() ? '' : '<p><small>🔑 Sign in on the start screen to keep your scores on every device.</small></p>'}`,
  [['🔁 Play again', () => start(), 'go'], ['🎨 Pick a theme', menu]]);
}
$('menu').onclick = () => (G && !G.over ? pause() : menu());
$('snd').onclick = () => { muted = !muted; pref('mute', muted ? '1' : '0'); $('snd').textContent = muted ? '🔇' : '🔊'; if (!muted) tone(N(3), .1); };
$('snd').textContent = muted ? '🔇' : '🔊';

// ---------------------------------------------------------------- the start screen
function menu() {
  if (coach) coach.close(); G = null; paused = false; const d = save.data, best = d.best[theme.id] || 0;
  $('start').hidden = false; $('title').textContent = '🕹️ Pinball';
  $('start').innerHTML = `<div class="card"><div style="font-size:54px">${theme.e}</div><h2>Pinball</h2><p>Launch the ball, flip it back up, and light up the table!</p>
    <button class="wide go" data-do="play">▶️ Play ${esc(theme.name)}${best ? `<br><small>Your best: ${best.toLocaleString()}</small>` : ''}</button>
    <h3 style="margin-top:16px">🎨 Pick a theme</h3><div class="themes">${THEMES.map((x) => `<button data-th="${x.id}" class="${x.id === theme.id ? 'on' : ''}" style="--a:${x.bg[1]};--b:${x.field[0]}"><b>${x.e}</b>${esc(x.name)}<small>${d.best[x.id] ? `🏆 ${d.best[x.id].toLocaleString()}` : esc(x.blurb)}</small></button>`).join('')}</div>
    <button class="wide" data-do="how" data-played="${d.games}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your scores are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your scores</button>'}<a class="wide" href="../">🏠 All games</a></div>`;
  document.documentElement.style.setProperty('--bar', theme.bg[0]);
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset; unlock();
  if (x.th) { theme = themeOf(x.th); pref('theme', theme.id); layerFor = ''; tone(N(3), .1); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.do === 'play') start();
  if (x.do === 'learn') learn();
  if (x.do === 'sign' && await save.signIn('Your best scores will be there on any device.')) menu();
  if (x.do === 'how') box(`<h2>❓ How to play</h2>
    <p>🚀 <b>Launch:</b> hold the right side of the screen, then let go. Hold longer to launch harder.</p>
    <p>👈👉 <b>Flip:</b> tap the left or right side of the screen to flip that flipper. Hold it up to catch the ball.</p>
    <p>⌨️ On a keyboard: ← and → (or Z and M) flip, and the space bar launches.</p>
    <p>💥 Hit the bumpers, the letters, the 3 lanes at the top, the hole and the loop up the left side.</p>
    <p>✨ Light all 3 top lanes to multiply your points, up to ×5. Flipping moves the lit lanes along.</p>
    <p>🔤 Light all 6 letters to spell the word for 5,000 points.</p>
    <p>🎯 The middle of the table shows your mission. Every mission ranks you up. Every 3rd one starts multiball, and the 4th gives an extra ball.</p>
    <p>🛡️ You have 3 balls. For 8 seconds after a launch, a lost ball comes back.</p>`, [['👍 Got it', null, 'go']]);
};

// ---------------------------------------------------------------- 🎓 learn to play
// #spot sits over a place on the table so the coach can point at it.
function spot(where) {
  if (where !== undefined) tip = where; const el = $('spot'); if (!tip) { el.style.display = 'none'; return; }
  const [x, y, w, h] = tip; Object.assign(el.style, { display: 'block', left: ox + x * sc + 'px', top: oy + y * sc + 'px', width: w * sc + 'px', height: h * sc + 'px' });
}
let step = 0, hits = 0, since = 0;
function learn() {
  coach ||= new window.JGCoach({ name: '🕹️ Pinball', onExit: () => { coach.close(); spot(null); menu(); } });
  step = 0; hits = 0; start(true); since = now(); lesson();
}
function lesson() {
  if (!G?.practice) return; const t = now();
  if (step === 0 && !G.ready && !G.T.balls.some((b) => b.x > LANE_X)) { step = 1; since = t; }
  if (step === 1 && G.flips > 0 && G.T.balls.some((b) => b.y < 560)) { step = 2; since = t; hits = G.hits; }
  if (step === 2 && (G.hits - hits >= 4 || t - since > 25)) { step = 3; since = t; }
  if (step === 3 && (G.done > 0 || t - since > 30)) { step = 4; }
  const key = 'p' + step + (G.ready ? 'r' : '');
  if (coach._k === key) return; coach._k = key;
  if (G.ready) { spot([LANE_X - 4, 560, 44, H - 560]); return coach.show({ key, step: '1/4', title: '🚀 Launch the ball', body: '<p><b>Hold the right side</b> of the screen, then <b>let go</b>. Hold longer for a harder launch.</p><p>⌨️ Or press the space bar.</p>', point: '#spot', where: 'top' }); }
  spot(null);
  if (step <= 1) return coach.show({ key, step: '2/4', title: '👆 Flip it!', body: '<p>When the ball comes down, <b>tap the left or right side</b> to flip that flipper.</p><p>No rush: in practice the ball always comes back.</p>', where: 'top' });
  if (step === 2) return coach.show({ key, step: '3/4', title: '💥 Nice!', body: '<p>Aim for the <b>bumpers</b>, the <b>letters</b> on the sides and the <b>hole</b> at the top right. They’re worth the most points.</p>', where: 'top' });
  if (step === 3) return coach.show({ key, step: '4/4', title: '🎯 Missions', body: '<p>The middle of the table tells you your <b>mission</b>. Do it to rank up!</p><p>Every 3rd mission starts multiball.</p>', where: 'top' });
  coach.done({ title: '🎉 You’re a pinball player!', body: '<p>In a real game you have 3 balls. Try to beat your best score!</p>', buttons: [['▶️ Play for real', () => { coach.close(); start(); }], ['🔁 Practice again', learn]] });
}

if (/[?&]debug\b/.test(location.search)) window.pinball = { game: () => G, log: [] };   // for testing
menu(); raf = requestAnimationFrame(frame);
