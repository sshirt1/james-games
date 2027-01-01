// 📝 The scratch pad: a sheet of squared paper that floats over a problem, to work things out on with a finger, pen or mouse.
// Drag its top bar to move it and any corner to make it bigger or smaller. Its size and place are kept on this device only
// (a phone and an iPad need different ones), one for upright screens and one for sideways. The drawing is never saved.
const KEY = 'mathMountain.pad', MINW = 250, MINH = 190, EDGE = 6, BAR = 54;
const INKS = ['#1c2a3f', '#e03131', '#1c7ed6'];
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const way = () => (innerWidth > innerHeight ? 'wide' : 'tall');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));

// A box that fits on the screen, whatever was saved or dragged.
export function fit(b, W, H) {
  const w = clamp(b.w, Math.min(MINW, W - 2 * EDGE), W - 2 * EDGE), h = clamp(b.h, Math.min(MINH, H - 2 * EDGE), H - 2 * EDGE);
  return { x: clamp(b.x, EDGE, W - EDGE - w), y: clamp(b.y, EDGE, H - EDGE - h), w, h };
}
// The box after a corner ('nw', 'ne', 'sw', 'se') is dragged by dx, dy: the opposite corner stays where it is.
export function stretch(b, c, dx, dy, W, H) {
  let { x, y, w, h } = b; const r = x + w, d = y + h;
  if (c[1] === 'e') w = clamp(w + dx, MINW, W - EDGE - x); else { x = clamp(x + dx, EDGE, r - MINW); w = r - x; }
  if (c[0] === 's') h = clamp(h + dy, MINH, H - EDGE - y); else { y = clamp(y + dy, EDGE, d - MINH); h = d - y; }
  return { x, y, w, h };
}

// start(): the box to open with the first time (before the player has picked their own). changed(): opened or closed.
export function scratchPad({ start, changed }) {
  const el = document.createElement('section'); el.id = 'scratch'; el.hidden = true; el.setAttribute('aria-label', 'Scratch pad');
  el.innerHTML = `<div class="sbar">${INKS.map((c, i) => `<button data-ink="${i}" aria-label="${['Dark', 'Red', 'Blue'][i]} pen"><i style="background:${c}"></i></button>`).join('')}
      <button data-s="rub" aria-label="Eraser">🧽</button><button data-s="undo" aria-label="Undo">↩️</button><button data-s="clear" aria-label="Clear the pad">🗑️</button><button data-s="close" aria-label="Close the scratch pad">✖️</button></div>
    <canvas></canvas>${['nw', 'ne', 'sw', 'se'].map((c) => `<b class="grip g-${c}" data-c="${c}" aria-hidden="true"></b>`).join('')}`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  let box = null, list = [], ink = 0, rub = false, act = null;   // list: lines { c, w, rub, p } and { clear: 1 }, so 🗑️ can be undone

  const line = (s, from = 0) => {
    g.globalCompositeOperation = s.rub ? 'destination-out' : 'source-over'; g.strokeStyle = g.fillStyle = s.c; g.lineWidth = s.w; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); if (s.p.length === 1) { g.arc(s.p[0][0], s.p[0][1], s.w / 2, 0, 7); g.fill(); return; }
    const a = Math.max(0, from - 1); g.moveTo(...s.p[a]); for (let i = a + 1; i < s.p.length; i++) g.lineTo(...s.p[i]); g.stroke();
  };
  const redraw = () => {
    const r = Math.min(3, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * r); cv.height = Math.round(h * r); g.setTransform(r, 0, 0, r, 0, 0);
    for (const s of list.slice(list.map((x) => !!x.clear).lastIndexOf(true) + 1)) line(s);
    tools();
  };
  const tools = () => {
    el.querySelectorAll('[data-ink]').forEach((b) => b.classList.toggle('on', !rub && +b.dataset.ink === ink)); el.querySelector('[data-s="rub"]').classList.toggle('on', rub);
    el.querySelector('[data-s="undo"]').disabled = !list.length; el.querySelector('[data-s="clear"]').disabled = !list.length || !!list.at(-1).clear;
  };
  const place = () => { Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }); };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [way()]: box })); } catch (e) { /* private mode */ } };
  const settle = () => { const s = read()[way()]; box = fit(s && [s.x, s.y, s.w, s.h].every(Number.isFinite) ? s : start(), innerWidth, innerHeight); place(); redraw(); };

  const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10]; };
  el.addEventListener('pointerdown', (e) => {
    if (act || e.button > 0 || e.target.closest('button')) return; const c = e.target.dataset.c; e.preventDefault();
    if (e.target === cv) { const s = { c: INKS[ink], w: rub ? 26 : 3.5, rub, p: [at(e)] }; list.push(s); line(s); tools(); act = { id: e.pointerId, s }; } else act = { id: e.pointerId, c, x: e.clientX, y: e.clientY, b: { ...box } };
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* already let go */ }
  });
  el.addEventListener('pointermove', (e) => {
    if (!act || e.pointerId !== act.id) return;
    if (act.s) { const n = act.s.p.length, more = e.getCoalescedEvents?.() || []; for (const m of more.length ? more : [e]) act.s.p.push(at(m)); line(act.s, n); return; }
    const dx = e.clientX - act.x, dy = e.clientY - act.y;
    box = act.c ? stretch(act.b, act.c, dx, dy, innerWidth, innerHeight) : fit({ ...act.b, x: act.b.x + dx, y: act.b.y + dy }, innerWidth, innerHeight);
    place(); if (act.c) redraw();
  });
  const up = (e) => { if (!act || e.pointerId !== act.id) return; if (!act.s) keep(); act = null; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });   // never scroll the page while drawing
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.ink) { ink = +x.ink; rub = false; tools(); }
    if (x.s === 'rub') { rub = !rub; tools(); }
    if (x.s === 'undo') { list.pop(); redraw(); }
    if (x.s === 'clear') { list.push({ clear: 1 }); redraw(); }
    if (x.s === 'close') api.close();
    b.blur();
  });
  addEventListener('resize', () => { if (!el.hidden && !act) settle(); });
  const api = {
    open() { if (!el.hidden) return; el.hidden = false; changed(true); settle(); },
    close() { if (el.hidden) return; el.hidden = true; act = null; changed(false); },
    toggle() { if (el.hidden) api.open(); else api.close(); },
    fresh() { list = []; act = null; if (!el.hidden) redraw(); },   // a clean sheet for the next problem
    get on() { return !el.hidden; },
  };
  return api;
}
