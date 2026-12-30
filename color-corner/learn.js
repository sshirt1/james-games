// ✏️ Learn to draw: pick one of Color Corner's pictures and draw it one part at a time, three ways:
//   ✏️ Trace it: dots show where the next part goes, and a pencil shows how it's drawn. It says how much was traced.
//   👀 Copy it: the little picture shows each part being drawn, and the paper is blank.
//   🌟 On my own: the whole picture to look at, and a blank paper.
// The finished drawing goes in My gallery like a blank page (black pen lines), ready to color in.
// On this device: the lesson being drawn (NOW, so a reload or a phone call loses nothing) and what was finished (DONE).
import { LESSONS, LESSON } from './lessons.js';
import { guideOf, drawRows, lengthOf, score, starsFor } from './guide.js';
import { SIZE, pack, unpack, thin } from './engine.js';
import { render } from './board.js';
import { paintStroke } from '../doodle-telephone/pad.js';
const $ = (id) => document.getElementById(id), esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOW = 'colorCorner.learnNow', DONE = 'colorCorner.learned', INK = '#212529', PEN = 10;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
export const WAYS = { t: ['✏️', 'Trace it', 'Follow the dots'], c: ['👀', 'Copy it', 'Watch, then draw'], o: ['🌟', 'On my own', 'No help at all'] };
const NEXT = { t: 'c', c: 'o' }, a = (name) => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name.toLowerCase();

export function learning(api) {   // api: { box, toast, ding, top, screen(name), keep(pic) → id or null, colorIn(id), leave() }
  let L = null, anim = 0, warned = -1, cool = false;
  const steps = () => (L.way === 'o' ? [{ say: `the whole ${L.lesson.name.toLowerCase()}`, rows: guideOf(L.lesson).all }] : L.lesson.steps.map((s, i) => ({ say: s.say, rows: guideOf(L.lesson).steps[i] })));
  const save = () => write(NOW, { p: L.lesson.page, w: L.way, s: L.step, l: L.lines, st: L.stars });
  const strokes = (i) => (L.lines[i] || []).map(unpack).filter(Boolean);
  const done = () => read(DONE, {});

  // ---- the list of pictures ----
  function list() {
    stop(); L = null; $('learn').hidden = true; $('screen').hidden = false; api.screen('lessons'); const d = done(), now = read(NOW, null), go = now && LESSON[now.p];
    $('screen').innerHTML = api.top('✏️ Learn to draw') + `<div class="card">${go ? `<button class="wide go" data-lkeep="1">▶️ Keep going: ${esc(go.name)}</button>` : ''}
      <div class="pics lessons">${LESSONS.map((l) => { const r = d[l.page] || {}; return `<button class="pic" data-lesson="${l.page}"><canvas width="240" height="240"></canvas><span>${esc(l.name)}</span><em class="${r.t || r.c || r.o ? '' : 'none'}">${r.t ? '⭐'.repeat(r.t) : ''}${r.c ? '👀' : ''}${r.o ? '🌟' : ''}</em></button>`; }).join('')}</div></div>`;
    $('screen').scrollTop = 0; const cs = [...$('screen').querySelectorAll('[data-lesson] canvas')]; let i = 0;
    const work = () => { const c = cs[i++]; if (!c || !c.isConnected) return; outline(c, LESSON[c.parentNode.dataset.lesson]); setTimeout(work); }; setTimeout(work);
  }
  function outline(c, lesson, upto = Infinity, more = null) {   // the picture's lines, small
    const g = c.getContext('2d'), G = guideOf(lesson), k = c.width / SIZE; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0);
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = Math.max(7, 2 / k); G.steps.slice(0, upto).forEach((r) => drawRows(g, r)); for (const [i, p] of G.solid) if (upto === Infinity || lesson.steps.slice(0, upto).some((s) => s.shapes.includes(i))) g.fill(p);
    more?.(g, k);
  }
  function pick(page) {
    const l = LESSON[page], r = done()[page] || {}, now = read(NOW, null), mine = now?.p === page ? now : null;
    const d = api.box(`<h2>${esc(l.name)}</h2><canvas class="show" width="560" height="560"></canvas><p>How do you want to draw it?</p>`, [
      ...(mine ? [[`▶️ Keep going (${WAYS[mine.w][0]} ${WAYS[mine.w][1]})`, () => begin(page, mine.w, mine), 'go']] : []),
      ...Object.entries(WAYS).map(([w, [e, n, say]]) => [`${e} ${n} <small>${say}${w === 't' && r.t ? ' · ' + '⭐'.repeat(r.t) : r[w] && w !== 't' ? ' · ✅' : ''}</small>`, () => begin(page, w), !mine && w === 't' ? 'go' : '']), ['Not now']]);
    outline(d.querySelector('canvas'), l);
  }

  // ---- drawing ----
  function begin(page, way, old) {
    const lesson = LESSON[page]; L = { lesson, way, step: 0, lines: [], stars: [], counted: false };
    if (old && old.p === page && old.w === way) { L.step = Math.min(old.s | 0, steps().length - 1); L.lines = Array.isArray(old.l) ? old.l.map((x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string') : [])) : []; L.stars = Array.isArray(old.st) ? old.st : []; L.counted = true; }
    save(); api.screen('learn'); $('screen').hidden = true; $('learn').hidden = false; $('ltitle').textContent = `${WAYS[way][0]} ${lesson.name}`; warned = -1; size(); show(true);
  }
  function size() {
    if (!L || $('learn').hidden) return; const r = $('lwrap').getBoundingClientRect(), n = Math.floor(Math.min(r.width, r.height)); if (n < 10) return;
    $('lpaper').style.width = $('lpaper').style.height = n + 'px'; const px = Math.min(1600, Math.round(n * Math.min(2, devicePixelRatio || 1)));
    for (const c of $('lpaper').querySelectorAll('canvas')) if (c.width !== px) { c.width = c.height = px; }
    const e = $('lex'), m = Math.round(e.getBoundingClientRect().width * Math.min(2, devicePixelRatio || 1)); if (m && e.width !== m) e.width = e.height = m;
    paint(); guide(); example();
  }
  new ResizeObserver(size).observe(document.getElementById('lwrap'));
  const ctx = (id) => { const c = $(id), g = c.getContext('2d'), k = c.width / SIZE; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round'; return g; };
  function paint() { const g = ctx('link'); L.lines.forEach((_, i) => strokes(i).forEach((p) => paintStroke(g, { c: INK, w: PEN, b: 'pen', p }, 0))); }
  function guide() {   // the dots (trace only), and very faintly the parts still to come
    const g = ctx('lguide'); if (L.way !== 't') return; const S = steps();
    g.strokeStyle = '#f0e9f8'; g.lineWidth = 6; S.slice(L.step + 1).forEach((s) => drawRows(g, s.rows));
    g.strokeStyle = '#9775fa'; g.lineWidth = 11; g.setLineDash([.1, 17]); drawRows(g, S[L.step].rows); g.setLineDash([]);
  }
  function example(upto = Infinity) {   // the little picture: parts done in black, this one in purple (as far as `upto`), what's next faint
    const c = $('lex'); if (!c.width) return; const S = steps(), i = L.step;
    if (L.way === 'o') { outline(c, L.lesson); return; }
    outline(c, L.lesson, i, (g, k) => { g.lineWidth = Math.max(7, 2 / k); if (L.way === 't') { g.strokeStyle = '#e9e2f2'; S.slice(i + 1).forEach((s) => drawRows(g, s.rows)); } g.strokeStyle = '#7048e8'; g.lineWidth = Math.max(10, 3 / k); drawRows(g, S[i].rows, upto); });
  }
  function show(first) {   // a step's words, dots and buttons
    const S = steps(), n = S.length, i = L.step, last = i === n - 1;
    $('lnum').textContent = L.way === 'o' ? 'Look at the little picture' : `Step ${i + 1} of ${n}`; $('lsay').textContent = `Draw ${S[i].say}`;
    $('ldots').innerHTML = n > 1 ? S.map((_, k) => `<i class="${k < i ? 'on' : k === i ? 'now' : ''}"></i>`).join('') : '';
    $('lnext').innerHTML = last ? '✅ Done' : 'Next ➡️'; $('lprev').disabled = i === 0; $('lprev').hidden = n === 1; $('lshow').hidden = L.way === 'o';
    $('lmeter').hidden = L.way !== 't'; head(); meter(true); paint(); guide(); example(); if (first !== false && L.way !== 'o') setTimeout(() => demo(), first ? 500 : 250);
  }
  const head = () => { $('lundo').disabled = !(L.lines[L.step] || []).length; };
  function meter(quiet) {   // how much of this part was traced
    if (L.way !== 't') { $('lnext').classList.toggle('ready', !!(L.lines[L.step] || []).length); return; }
    const r = score(steps()[L.step].rows, strokes(L.step)), ok = r.got >= .85; $('lmeter').firstChild.style.width = Math.round(r.got * 100) + '%'; $('lmeter').classList.toggle('full', ok);
    if (ok && !$('lnext').classList.contains('ready') && !quiet) { api.ding(660, .12); api.ding(880, .18, .1); api.toast(['✨ Great tracing!', '🌟 Super!', '👏 Nice lines!'][L.step % 3]); }
    $('lnext').classList.toggle('ready', ok); return r;
  }
  // 👀 the pencil draws this part, then the line fades away (trace), or it's drawn in the little picture (copy)
  function demo() {
    stop(); if (!L || L.way === 'o') return; const rows = steps()[L.step].rows, len = lengthOf(rows), ms = Math.max(1200, Math.min(4500, len / .7)), t0 = performance.now(), pen = $('pencil'), me = ++anim;
    const tick = (now) => {
      if (me !== anim) return; const t = Math.min(1, (now - t0) / ms), at = len * (1 - (1 - t) ** 1.6);
      if (L.way === 't') { const g = ctx('lanim'); g.strokeStyle = 'rgba(51,154,240,.9)'; g.lineWidth = 11; const e = drawRows(g, rows, at); if (e) { pen.hidden = false; pen.style.left = e[0] / SIZE * 100 + '%'; pen.style.top = e[1] / SIZE * 100 + '%'; } }
      else example(at);
      if (t < 1) requestAnimationFrame(tick); else setTimeout(() => { if (me !== anim) return; pen.hidden = true; if (L.way === 't') { $('lanim').classList.add('fade'); setTimeout(() => { if (me === anim) stop(); }, 450); } }, 350);
    };
    requestAnimationFrame(tick);
  }
  function stop() { anim++; const c = $('lanim'); c.classList.remove('fade'); c.getContext('2d').clearRect(0, 0, c.width, c.height); $('pencil').hidden = true; if (L && L.way === 'c') example(); }
  function next() {
    const S = steps(), mine = strokes(L.step); if (!mine.length) { api.toast(L.way === 't' ? '✏️ Draw over the dots first!' : '✏️ Draw it on your paper first!'); return; }
    if (L.way === 't') { const r = score(S[L.step].rows, mine); if (r.got < .5 && warned !== L.step) { warned = L.step; api.toast('Almost! Try to go over more of the dots.', 2400); return; } L.stars[L.step] = starsFor(r); }
    api.ding(520 + L.step * 30, .12); stop(); if (L.step === S.length - 1) { finish(); return; } L.step++; save(); show();
  }
  function prev() { if (L.step) { stop(); L.step--; save(); show(false); } }
  function undo() { const l = L.lines[L.step]; if (!l?.length) return; l.pop(); save(); api.ding(300, .08); paint(); head(); meter(true); }
  function finish() {
    const stars = L.way === 't' ? Math.max(1, Math.round(L.stars.reduce((x, y) => x + (y || 1), 0) / steps().length)) : 0, d = done(), r = d[L.lesson.page] ||= {};
    if (L.way === 't') r.t = Math.max(r.t || 0, stars); else r[L.way] = 1; write(DONE, d); write(NOW, null);
    const pic = { p: 'blank', o: L.lines.flat().map((s) => ['s', 0, PEN, 0, 0, s]) }, id = api.keep(pic), name = L.lesson.name, page = L.lesson.page, way = L.way; L = null; [523, 659, 784, 1046].forEach((f, k) => api.ding(f, .25, k * .1));
    const b = api.box(`<h2>🎉 You drew ${esc(a(name))}!</h2>${stars ? `<p class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</p>` : ''}<div class="hold"></div><p>${id ? 'It’s in your gallery.' : 'Your gallery is full, so this one wasn’t kept. Take one down to make room.'}</p>`, [
      ...(id ? [['🖍️ Color it in', () => api.colorIn(id), 'go']] : []),
      ...(NEXT[way] ? [[way === 't' ? '👀 Now try it with no dots' : '🌟 Now draw it on your own', () => begin(page, NEXT[way]), id ? '' : 'go']] : []),
      ['✏️ Draw something else', list]]);
    const c = render(pic, 800); c.className = 'show'; b.querySelector('.hold').append(c);
  }
  // ---- fingers ----
  const paper = $('lpaper'); let live = null;
  const pos = (e) => { const r = paper.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * SIZE), Math.round((e.clientY - r.top) / r.height * SIZE)]; };
  paper.addEventListener('pointerdown', (e) => {
    if (!L || live || e.button > 0) return; e.preventDefault(); try { paper.setPointerCapture(e.pointerId); } catch (x) { /* */ }
    if (anim && !$('pencil').hidden) stop(); live = { id: e.pointerId, p: pos(e) }; paintStroke($('link').getContext('2d'), { c: INK, w: PEN, b: 'pen', p: live.p }, 0);
    if (!L.counted) { L.counted = true; window.jgUsage?.start(); }
  });
  paper.addEventListener('pointermove', (e) => {
    if (live?.id !== e.pointerId) return; const p = live.p, from = p.length - 2, all = e.getCoalescedEvents?.() || [];
    for (const q of (all.length ? all : [e]).map(pos)) if (Math.abs(q[0] - p[p.length - 2]) + Math.abs(q[1] - p[p.length - 1]) >= 3 && p.length < 8000) p.push(Math.max(-50, Math.min(850, q[0])), Math.max(-50, Math.min(850, q[1])));
    if (p.length > from + 2) paintStroke($('link').getContext('2d'), { c: INK, w: PEN, b: 'pen', p }, from);
  });
  const up = (e) => {
    if (live?.id !== e.pointerId) return; const p = live.p; live = null; if (e.type === 'pointercancel') { paint(); return; }
    (L.lines[L.step] ||= []).push(pack(thin(p.length === 2 ? [p[0], p[1], p[0], p[1]] : p))); save(); paint(); head(); meter();
  };
  paper.addEventListener('pointerup', up); paper.addEventListener('pointercancel', up);
  $('lnext').onclick = () => { if (cool) return; cool = true; setTimeout(() => (cool = false), 350); next(); }; $('lprev').onclick = prev; $('lundo').onclick = undo; $('lshow').onclick = demo; $('lback').onclick = list;
  $('lsound').onclick = () => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance($('lsay').textContent); u.rate = .9; speechSynthesis.speak(u); } catch (e) { /* no voice */ } };
  addEventListener('keydown', (e) => { if (L && !$('learn').hidden && !$('dlg').open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } });
  return { busy: () => !!L, list, pick, resume: () => { const n = read(NOW, null); if (n && LESSON[n.p]) begin(n.p, n.w, n); else list(); }, close: () => { stop(); L = null; $('learn').hidden = true; } };
}
