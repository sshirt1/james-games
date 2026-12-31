// ☄️ Comet Keys: the screens and the flying. Levels, words and saves are in engine.js.
import { WORLDS, KINDS, SHIPS, keysOf, wordsFor, makeLevel, starsFor, testText, wpm, compare, WHO, ADULT, times, newPace, total, open, empty, merge, racePassage, raceTime, LENGTHS, PENALTY } from './engine.js';
import { $, box, toast, note, good, oops, tada, confetti, pick } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { placeHTML } from '../pinochle/js/place.js';
const save = smallSave({ game: 'comet_keys', key: 'cometKeys.v1', empty, merge, changed: () => { if (!G) menu(); } });
let G = null, raf = 0, coach = null, duel = null, duelClock = null;
const typing = () => G && (G.kind === 'test' || G.kind === 'duel');   // ⏱️ the typing test and 📬 a challenge race: type at your own speed
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm,.'], FING = { '#ffa8a8': 'qaz', '#ffd8a8': 'wsx', '#ffec99': 'edc', '#b2f2bb': 'rfvtgb', '#99e9f2': 'yhnujm', '#a5d8ff': 'ik,', '#d0bfff': 'ol.', '#fcc2d7': 'p' };
const color = (c) => Object.entries(FING).find(([, s]) => s.includes(c))[0];

function menu() {
  cancelAnimationFrame(raf); G = null; const d = save.data, T = total(d), next = [...Array(30).keys()].find((i) => !d.lv[i] && open(d, i)), ship = SHIPS.find(([, n]) => n > T);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div style="font-size:54px">${SHIPS[d.ship][0]}</div><h2>Comet Keys</h2><p>Type to catch comets and rescue your space friends!</p>${placeHTML('comet_keys', Object.keys(d.lv).length)}
    <button class="wide go" data-lv="${next ?? 29}">▶️ ${T ? 'Keep flying' : 'Play'}</button>${T ? `<button class="wide" data-do="shower">🌠 Star Shower<br><small>How long can you last?${d.best ? ` Your best: ${d.best}` : ''}</small></button>` : ''}
    <button class="wide" data-do="test">⏱️ Typing test<br><small>${d.tests.length ? `Last time: ${d.tests.at(-1)[1]} words a minute · Best: ${Math.max(...d.tests.map((x) => x[1]))}` : 'One minute: how fast can you type?'}</small></button>
    <div class="card" data-duel>${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>
    <button class="wide" data-do="how" data-played="${Object.keys(d.lv).length}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your stars</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>⭐ ${T} of 90</h3>${ship ? `<p>${ship[1] - T} more for ${ship[0]}!</p><div class="pbar"><i style="width:${(T / ship[1]) * 100}%"></i></div><br>` : ''}<div class="ships">${SHIPS.map(([e, n], i) => `<button data-ship="${i}" class="${i === d.ship ? 'on' : ''}" ${T >= n ? '' : 'disabled'}>${T >= n ? e : '🔒'}<small>⭐ ${n}</small></button>`).join('')}</div></div>
    ${WORLDS.map((w, k) => `<div class="card worlds"><h3>${w.e} ${w.name}<span title="${w.pal[1]}">${d.lv[k * 5 + 4] ? w.pal[0] : '🥚'}</span></h3><div class="lvs">${KINDS.map(([, e, n], j) => { const id = k * 5 + j; return `<button class="lv" data-lv="${id}" ${open(d, id) ? '' : 'disabled'} aria-label="${n}"><b>${open(d, id) ? e : '🔒'}</b>${n}<br><i>${'⭐'.repeat(d.lv[id]?.s || 0) || '&nbsp;'}</i></button>`; }).join('')}</div></div>`).join('')}`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.lv != null) begin(makeLevel(+x.lv, save.data.miss));
  if (x.ship != null) { save.data.ship = +x.ship; save.data.t = Date.now(); save.put(); note(700); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.do === 'shower') begin({ id: -2, kind: 'shower', w: Math.floor(Math.max(0, ...Object.keys(save.data.lv).map(Number)) / 5), items: [], hearts: 3, cps: 1 });
  if (x.do === 'test') test(); if (x.do === 'learn') learn();
  if (x.do === 'sign' && await save.signIn('Your stars will be there on any device.')) { menu(); duel?.start(); }
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>⌨️ Type a comet’s letters before it lands.</p><p>🔥 Don’t miss, and your points double, triple and more!</p><p>⚡ When the space bar glows, press it to catch everything.</p><p>🖐️ Key colors show which finger to use. A real keyboard works best.</p><p>⏱️ In the typing test, keep going after a mistake: it turns red, and ⌫ goes back to fix it.</p><p>📬 Challenge a friend: you both type the same lines. The quicker time wins the round, and every mistake still red at the end adds 2 seconds. The match keeps going until one of you ends it.</p><p>⚖️ Playing a kid? When you start a challenge, you can give them a head start of 15, 30 or 60 seconds a round.</p><p>The game speeds up or slows down to fit you. The typing test shows how fast you are and how much you’ve improved.</p>', [['👍 Got it', null, 'go']]);
};

// ---- flying ----
function begin(L) {
  $('start').hidden = true; for (const e of $('sky').querySelectorAll('.w,.lane,.cloud,.boom')) e.remove();
  const race = L.kind === 'race', tst = L.kind === 'test' || L.kind === 'duel', boss = L.kind === 'boss';
  G = { ...L, max: L.hearts, q: [...L.items], on: [], lock: null, hits: 0, slips: 0, streak: 0, score: 0, power: 0, n: 0, at: 0, wait: 0, last: performance.now(), clock: 0, pace: L.id === -1 ? .5 : save.data.pace, over: false };
  if (race) { G.text = L.items.join(' '); G.limit = G.text.length / (L.cps * G.pace) + 3; $('sky').insertAdjacentHTML('beforeend', '<div class="lane"><span id="rival">🌩️</span><span id="mine"></span></div>'); $('mine').textContent = SHIPS[save.data.ship][0]; }
  if (tst) { G.text = testText(); G.t0 = 0; G.typed = []; G.ok = 0; G.glow = (save.data.who ?? ADULT) < 4; G.top = -1; }
  if (L.kind === 'duel') { G.text = L.text; G.t0 = performance.now() - Math.max(0, Date.now() - L.t0); G.typed = L.typed || []; G.at = G.typed.length; G.ok = G.typed.filter((c, i) => c === G.text[i]).length; G.hits = G.ok; G.slips = G.at - G.ok; }   // glow on the next key only for kids up to 5th grade
  if (boss) { $('sky').insertAdjacentHTML('beforeend', '<div class="cloud">⛈️</div>'); nextBoss(); }
  $('me').hidden = race || tst; $('me').textContent = SHIPS[save.data.ship][0]; $('me').classList.toggle('flat', save.data.ship > 1); $('title').textContent = L.id >= 0 ? `${WORLDS[L.w].e} ${KINDS[L.id % 5][2]}` : L.kind === 'duel' ? `📬 vs ${L.name}` : tst ? '⏱️ Typing test' : L.id === -2 ? '🌠 Star Shower' : '🎓 Practice';
  if (L.id !== -1 && L.kind !== 'duel') window.jgUsage?.start();   // a challenge is counted by duel.js keys(); prompt(); hud(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
}
function keys() {
  const ok = new Set(keysOf(G.w)); $('app').classList.toggle('test', typing()); $('keys').innerHTML = ROWS.map((r) => `<div class="kr">${[...r].filter((c) => /[a-z]/.test(c) || G.w === 5).map((c) => `<button class="k${ok.has(c) ? '' : ' off'}" data-c="${c}" style="--f:${color(c)}">${c}</button>`).join('')}</div>`).join('') + `<div class="kr"><button class="k sp" data-c=" " style="--f:#ced4da">space</button>${typing() ? '<button class="k bk" data-c="⌫" style="--f:#ced4da" aria-label="Back">⌫</button>' : ''}</div>`;
}
const want = () => (typing() ? (G.glow ? G.text[G.at] : null) : G.kind === 'race' ? G.text[G.at] : G.kind === 'boss' ? G.word?.[G.at] : G.lock ? G.lock.t[G.lock.at] : [...G.on].sort((a, b) => b.p - a.p)[0]?.t[0]);
function hud() {
  if (G.kind === 'duel') $('hud').innerHTML = `<span>⏱️ ${duelClock ? duelClock(G.clock * 1000) : Math.floor(G.clock)}</span><span>${G.at - G.ok ? `❌ ${G.at - G.ok}` : '✅'}</span>`;
  else if (G.kind === 'test') $('hud').innerHTML = `<span>⏱️ ${Math.max(0, Math.ceil(60 - G.clock))}</span><span>${G.clock > 4 ? wpm(G.ok, G.clock) : '–'} wpm</span>`; else $('hud').innerHTML = `<span>${'❤️'.repeat(Math.max(0, G.kind === 'race' ? 0 : G.hearts))}</span><span>🔥×${times(G.streak)}</span><span>${G.score}</span>`; const c = want();
  for (const k of $('keys').querySelectorAll('.k')) { k.classList.toggle('next', k.dataset.c === c); if (k.dataset.c === ' ') { const f = G.power >= 20 && !['race', 'boss', 'test'].includes(G.kind); k.classList.toggle('full', f); k.textContent = f ? '⚡ catch them all!' : 'space'; } }
}
const mark = (t, at) => `<b>${t.slice(0, at)}</b>${t[at] ? `<u>${t[at] === ' ' ? '␣' : t[at]}</u>` : ''}${t.slice(at + 1)}`;
function prompt() { if (typing()) return testDraw(); $('prompt').innerHTML = G.kind === 'race' ? mark(G.text, G.at) : G.kind === 'boss' && G.word ? mark(G.word, G.at) : ''; }
// ⏱️ The test's text is drawn once, a letter per <i>, and only the letters that change are touched. The box shows 4 lines and moves up a
// line at a time, so the words ahead stay put while you read them. Mistakes turn red and you keep going; ⌫ goes back.
function testDraw() {
  const P = $('prompt'); if (!G.cs) { P.innerHTML = `<div class="tv"><div class="tt">${G.text.split(' ').map((w) => `<span>${[...w].map((c) => `<i>${c}</i>`).join('')}</span>`).join('<i> </i>')}</div></div>`; G.cs = [...P.querySelectorAll('i')]; G.drawn = 0; }
  for (let i = Math.min(G.drawn, G.at); i <= Math.max(G.drawn, G.at) && i < G.cs.length; i++) G.cs[i].className = i === G.at ? 'cur' : i < G.at ? (G.typed[i] === G.text[i] ? 'ok' : 'bad') : '';
  G.drawn = G.at; const e = G.cs[Math.min(G.at, G.cs.length - 1)], lh = parseFloat(getComputedStyle(P).lineHeight) || 40, top = Math.max(0, Math.round(e.offsetTop / lh) - 1) * lh;
  if (top !== G.top) { G.top = top; P.firstChild.firstChild.style.transform = `translateY(${-top}px)`; }
}
function nextBoss() { G.word = G.q.shift(); G.at = 0; G.wait = 0; if (G.word) G.fuse = 3.5 + G.word.length / (G.cps * G.pace) * 1.5; }
function spawn(t) { const e = document.createElement('div'); e.className = 'w'; e.textContent = t; $('sky').append(e); const W = $('sky').clientWidth, room = Math.max(0, W - e.offsetWidth - 16), lane = (G.n++ * .382) % 1; G.on.push({ t, at: 0, e, p: 0, x: 8 + room * lane, secs: 5.5 + t.length / (G.cps * G.pace) * 2.1 }); }
function boom(x, y, t = '✨') { const b = document.createElement('div'); b.className = 'boom'; b.textContent = t; b.style.left = x + 'px'; b.style.top = y + 'px'; $('sky').append(b); setTimeout(() => b.remove(), 500); }
function tick(now) {
  if (!G || G.over) return; raf = requestAnimationFrame(tick); const dt = Math.min(.1, (now - G.last) / 1000); G.last = now; if (document.querySelector('dialog[open]') || document.hidden || G.hold) return; if (typing()) { if (!G.t0) return; G.clock = (now - G.t0) / 1000; if (Math.floor(G.clock * 2) !== G.beat) { G.beat = Math.floor(G.clock * 2); hud(); } if (G.clock >= 60 && G.kind === 'test') testEnd(); return; } G.clock += dt;
  if (G.kind === 'race') { $('rival').style.left = Math.min(100, (G.clock / G.limit) * 100) + '%'; $('mine').style.left = (G.at / G.text.length) * 100 + '%'; return; }
  if (G.kind === 'boss') { G.wait += dt; const c = $('sky').querySelector('.cloud'); c.style.transform = `translateX(-50%) scale(${1 + (G.wait / G.fuse) * .35})`; if (G.wait > G.fuse) { G.wait = 0; hurt(); } return; }
  if (G.kind === 'shower') { G.pace = save.data.pace * (.8 + G.clock / 90); if (!G.q.length) { const l = wordsFor(G.w, 2, 4 + Math.min(6, Math.floor(G.clock / 15))); G.q.push(pick(l), pick(l), pick(l)); } }
  G.wait -= dt; if (G.q.length && G.on.length < 5 && (G.wait <= 0 || !G.on.length)) { const t = G.q[0], dup = G.on.some((o) => o.t[0] === t[0]); if (dup && G.on.length) { const k = G.q.findIndex((x) => !G.on.some((o) => o.t[0] === x[0])); if (k > 0) [G.q[0], G.q[k]] = [G.q[k], G.q[0]]; } if (!G.on.some((o) => o.t[0] === G.q[0][0])) { const x = G.q.shift(); spawn(x); G.wait = 1 + x.length / (G.cps * G.pace); hud(); } }
  const H = $('sky').clientHeight;
  for (const o of [...G.on]) { o.p += dt / o.secs; o.e.style.transform = `translate(${o.x}px,${o.p * (H - 100) - 10}px)`; if (o.p >= 1) { G.on = G.on.filter((q) => q !== o); if (G.lock === o) G.lock = null; o.e.remove(); boom(o.x + 30, H - 90, '💥'); hurt(); if (!G || G.over) return; } }
  if (!G.q.length && !G.on.length) finish(true);
}
function hurt() { G.streak = 0; oops(); if (G.id !== -1) G.hearts--; $('sky').classList.remove('shake'); void $('sky').offsetWidth; $('sky').classList.add('shake'); hud(); if (G.hearts <= 0) finish(G.kind === 'shower'); }
function right(c) { G.hits++; G.streak++; G.power++; G.score += 10 * times(G.streak); note(380 + Math.min(24, G.streak % 25) * 22, .07, 0, 'triangle', .08); if ([10, 25, 50].includes(G.streak)) { toast(`🔥 ${G.streak} in a row! Points ×${times(G.streak)}`); good(); } if (save.data.miss[c] && G.id !== -1 && Math.random() < .2) save.data.miss[c]--; }
function wrong(c) { G.slips++; G.streak = 0; oops(); if (c && G.id !== -1) save.data.miss[c] = Math.min(99, (save.data.miss[c] || 0) + 1); const e = G.lock?.e || (G.kind === 'race' || G.kind === 'boss' ? $('prompt') : null); if (e === $('prompt')) { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); } hud(); }
function caught(o) { G.on = G.on.filter((q) => q !== o); const y = o.p * ($('sky').clientHeight - 100) + 14, x = o.x + o.e.offsetWidth / 2; boom(x, y); $('me').style.left = x + 'px'; o.e.remove(); if (G.lock === o) G.lock = null; }
function type(c) {
  if (!G || G.over || document.querySelector('dialog[open]') || G.hold) return;
  if (typing()) {   // type at your own speed: every key moves on, a wrong one is marked red and counts against you
    if (c === '⌫') { if (!G.t0 || !G.at) return; G.at--; if (G.typed[G.at] === G.text[G.at]) G.ok--; G.typed.length = G.at; prompt(); hud(); if (G.kind === 'duel') keepDuel(); return; }
    const w = G.text[G.at]; if (!G.t0) G.t0 = performance.now(); G.typed[G.at] = c;
    if (c === w) { G.hits++; G.ok++; } else { G.slips++; if (w !== ' ') save.data.miss[w] = Math.min(99, (save.data.miss[w] || 0) + 1); }
    G.at++; prompt(); hud(); if (G.kind === 'duel') keepDuel(); if (G.at >= G.text.length) (G.kind === 'duel' ? duelEnd : testEnd)(); return; }
  if (c === '⌫') return;
  if (G.kind === 'race') { const w = G.text[G.at]; if (c !== w) return wrong(w === ' ' ? null : w); right(c); G.at++; prompt(); hud(); if (G.at >= G.text.length) finish(true); return; }
  if (c === ' ') { if (G.power >= 20 && G.on.length && G.kind !== 'boss') { G.power = 0; for (const o of [...G.on]) { G.score += 10 * (o.t.length - o.at); caught(o); } tada(); hud(); } return; }
  if (G.kind === 'boss') { const w = G.word[G.at]; if (c !== w) return wrong(w); right(c); if (++G.at >= G.word.length) { const e = $('sky').querySelector('.cloud'); boom(e.offsetLeft, e.offsetTop + 40, '⚡'); e.classList.remove('hurt'); void e.offsetWidth; e.classList.add('hurt'); good(); nextBoss(); if (!G.word) return finish(true); } prompt(); hud(); return; }
  let o = G.lock; if (!o) { o = [...G.on].sort((a, b) => b.p - a.p).find((q) => q.t[0] === c); if (!o) return G.on.length ? wrong([...G.on].sort((a, b) => b.p - a.p)[0].t[0]) : null; G.lock = o; o.e.classList.add('on'); }
  if (o.t[o.at] !== c) return wrong(o.t[o.at]);
  right(c); o.at++; o.e.innerHTML = mark(o.t, o.at); if (o.at >= o.t.length) { caught(o); note(900, .1, .03); } hud(); if (G.id === -1) tips();
}
addEventListener('keydown', (e) => { if (!G || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return; if (e.key === 'Backspace') { e.preventDefault(); return type('⌫'); } const c = e.key.toLowerCase(); if (/^[a-z,. ]$/.test(c)) { e.preventDefault(); if (!e.repeat) type(c); } });

$('keys').addEventListener('pointerdown', (e) => { const k = e.target.closest('[data-c]'); if (k) { e.preventDefault(); type(k.dataset.c); } });
$('keys').addEventListener('click', (e) => { const k = e.target.closest('[data-c]'); if (k && e.detail === 0) type(k.dataset.c); });
$('back').onclick = () => { if (!G) return menu(); if (G.id === -1) return coach.exit(); if (G.kind === 'duel') return G.over ? null : box('<h2>⏱️ The clock keeps going!</h2><p>You can come back to this, but the time doesn’t stop.</p>', [['▶️ Keep typing', null, 'go'], ['☰ Leave it for now', () => { keepDuel(); cancelAnimationFrame(raf); G = null; duel.close(); }], ['🏳️ Give up this round', () => duelDone(-1)]]); box('<h2>Leave this flight?</h2>', [['▶️ Keep flying', null, 'go'], ['☰ All levels', menu]]); };

function finish(won) {
  const g = G, d = save.data; g.over = true; cancelAnimationFrame(raf); if (g.id === -1) return tips();
  const acc = g.hits / Math.max(1, g.hits + g.slips), before = total(d);
  if (g.kind === 'shower') { const rec = g.score > d.best; d.best = Math.max(d.best, g.score); save.put(); rec ? (tada(), confetti()) : good(); return box(`<div style="font-size:54px">🌠</div><h2>${rec ? 'New record!' : 'Good flying!'}</h2><p style="font-size:26px">${g.score} points</p>${rec ? '' : `<p>Your best: ${d.best}</p>`}`, [['🔁 Again', () => begin({ ...g, hearts: g.max, items: [], score: 0 }), 'go'], ['☰ All levels', menu]]); }
  d.pace = newPace(d.pace, won, g.kind === 'race' ? (g.clock < g.limit ? 5 : 2) : g.hearts); d.t = Date.now();
  if (!won) { save.put(); return box(`<div style="font-size:54px">💫</div><h2>So close!</h2><p>You caught ${g.hits} letters. I’ll slow things down a little.</p>`, [['🔁 Try again', () => begin(makeLevel(g.id, d.miss)), 'go'], ['☰ All levels', menu]]); }
  const s = g.kind === 'race' ? (g.clock <= g.limit ? (acc >= .93 ? 3 : 2) : 1) : starsFor(acc, g.hearts, g.max), old = d.lv[g.id], pal = g.id % 5 === 4 && !old ? WORLDS[g.w].pal : null;
  d.lv[g.id] = { s: Math.max(s, old?.s || 0), b: Math.max(g.score, old?.b || 0) }; save.put(); const T = total(d), ship = SHIPS.find(([, n]) => n > before && n <= T), nx = SHIPS.find(([, n]) => n > T); tada(); if (s === 3 || pal || ship) confetti();
  box(`<div style="font-size:52px">${'⭐'.repeat(s)}</div><h2>${s === 3 ? 'Perfect flying!' : 'You did it!'}</h2>${pal ? `<p style="font-size:24px">You rescued <b>${pal[0]} ${pal[1]}</b>!</p>` : ''}${ship ? `<p style="font-size:24px">🎁 New ship: ${ship[0]}</p>` : ''}
    <p>${g.score} points${old && g.score > old.b ? ' · 🏆 your best!' : ''} · ${Math.round(acc * 100)}% right${g.kind === 'race' || g.kind === 'boss' ? ` · ⌨️ ${wpm(g.hits, g.clock)} words a minute` : ''}</p>${g.kind === 'race' ? `<p>${g.clock <= g.limit ? '🏁 You beat the storm!' : '🌩️ The storm got there first. Race again?'}</p>` : ''}${nx && !ship ? `<p>${nx[1] - T} more ⭐ for ${nx[0]}</p>` : ''}${placeHTML('comet_keys', Object.keys(d.lv).length)}`,
  [...(g.id < 29 ? [['▶️ Next', () => begin(makeLevel(g.id + 1, d.miss)), 'go']] : []), ['🔁 Again', () => begin(makeLevel(g.id, d.miss))], ['☰ All levels', menu]]);
}
// ---- ⏱️ typing test ----
function who(then) { box('<h2>Who’s typing?</h2><p>So the test can compare you with the right people.</p>', WHO.map(([n], i) => [n, () => { save.data.who = i; save.data.t = Date.now(); save.put(); then(); }])); }
function test() { if (save.data.who == null) return who(test); begin({ id: -3, kind: 'test', w: 5, items: [], hearts: 1, cps: 1 }); toast('The clock starts with your first key!', 2600); }
function chart(T) {   // the last 20 tests
  const L = T.slice(-20); if (L.length < 2) return ''; const hi = Math.max(10, ...L.map((x) => x[1])) * 1.15, X = (i) => 14 + i * 272 / (L.length - 1), Y = (v) => 96 - v / hi * 84;
  return `<svg viewBox="0 0 300 112" role="img" aria-label="Your last ${L.length} tests, from ${L[0][1]} to ${L.at(-1)[1]} words a minute" style="width:100%"><line x1="10" x2="290" y1="96" y2="96" stroke="#cfc8e6" stroke-width="2"/><polyline points="${L.map((x, i) => `${X(i)},${Y(x[1])}`).join(' ')}" fill="none" stroke="#364fc7" stroke-width="4" stroke-linejoin="round"/>${L.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x[1])}" r="4.500" fill="#364fc7"/>`).join('')}<text x="14" y="110" font-size="11" fill="#5b5470">${L.length} tests</text><text x="${X(L.length - 1)}" y="${Math.max(12, Y(L.at(-1)[1]) - 9)}" text-anchor="end" font-size="14" font-weight="700" fill="#364fc7">${L.at(-1)[1]}</text></svg>`;
}
function testEnd() {
  const g = G, d = save.data; g.over = true; cancelAnimationFrame(raf); const w = wpm(g.ok, 60), acc = Math.round(g.hits / Math.max(1, g.hits + g.slips) * 100), old = Math.max(0, ...d.tests.map((x) => x[1])), first = !d.tests.length; d.tests.push([Date.now(), w, acc]); d.tests = d.tests.slice(-100); save.put();
  const c = compare(d.who, w), best = w > old; if (best) { tada(); confetti(); } else good(); const weak = Object.entries(d.miss).filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k.toUpperCase());
  box(`<div style="font-size:60px;font-weight:700;line-height:1.1;color:#364fc7">${w}</div><h2>words a minute</h2><p>${acc}% right${best && !first ? ' · 🏆 your best yet!' : first ? '' : ` · your best is ${old}`}</p><p><b>${c.text}</b></p>${c.p ? `<div class="pbar"><i style="width:${c.p}%"></i></div>` : ''}${chart(d.tests)}${weak.length ? `<p>Keys to practice: <b>${weak.join(' ')}</b>. They’ll come up more in the levels.</p>` : ''}<p><small>${d.who === ADULT ? 'An estimate from a 2018 study of 168,000 people, many of them keen typists.' : 'Usual ranges are Typing.com’s guidelines for each grade.'}</small></p>`,
    [['🔁 Try again', test, 'go'], ['👤 Change who’s typing', () => who(test)], ['☰ Menu', menu]]);
}
// ---- 🎓 learn to play ----
function learn() { coach ||= new window.JGCoach({ name: '☄️ Comet Keys', avoid: '#keys, #prompt', onExit: () => { coach.close(); menu(); } }); begin({ id: -1, kind: 'words', w: 0, items: ['f', 'j', 'sad', 'flag'], hearts: 5, cps: .5 }); G.hold = true; tips(); }
function tips() {
  if (G.over) return coach.done({ title: '🎉 You can fly!', body: '<p>Catch every comet to win stars. Stars unlock new ships!</p>', buttons: [['▶️ Play for real', () => { coach.close(); begin(makeLevel(0, save.data.miss)); }], ['🔁 Practice again', learn]] });
  if (G.hold) return coach.show({ key: 'a', title: '⌨️ Fingers ready!', body: '<p>Rest your pointer fingers on <b>F</b> and <b>J</b>. On a real keyboard, those keys have little bumps.</p>', next: () => { G.hold = false; tips(); } });
  coach.show(G.hits < 2 ? { key: 'b', title: '☄️ Type the letter', body: '<p>Press the letter on the comet. Its key glows.</p>' } : { key: 'c', title: '☄️ Now whole words', body: '<p>Type each letter in order. Catch it before it lands!</p>' });
}
// ---- 📬 Challenge a friend: the same lines for both, one after the other (../pinochle/js/duel.js). Typed keys are kept on the
// device while a round is played, so closing the page loses nothing (the clock keeps going, as in every challenge).
const DKEY = 'cometKeys.v1.duel';
function keepDuel() { if (G?.kind !== 'duel') return; try { localStorage.setItem(DKEY, JSON.stringify({ at: G.wall, typed: G.typed, ms: G.ms || null })); } catch (e) { /* private mode */ } }
function duelEnd() {
  const g = G; g.over = true; cancelAnimationFrame(raf); const t = raceTime(g.text, g.typed, Date.now() - g.wall); g.ms = t.ms; keepDuel();
  $('prompt').innerHTML = `<div class="duelEnd"><b>🏁 Done!</b><br>${duelClock(t.ms - t.wrong * PENALTY)}${t.wrong ? ` + ${t.wrong} mistake${t.wrong > 1 ? 's' : ''} × 2 sec` : ' with no mistakes'}<br><b>= ${duelClock(t.ms)}</b></div>`; if (t.wrong) good(); else { tada(); confetti(); }
  setTimeout(() => { if (G === g) duelDone(t.ms); }, 2600);
}
function duelDone(ms) { try { localStorage.removeItem(DKEY); } catch (e) { /* */ } cancelAnimationFrame(raf); G = null; duel.finish(ms); }
(async () => {
  const link = new URLSearchParams(location.search).get('g'), slot = () => document.querySelector('[data-duel]');
  if (!await (await import('../pinochle/js/cloudlogin.js')).accounts()) { if (slot()) slot().innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const M = await import('../pinochle/js/duel.js'); duelClock = M.clock;
  duel = new M.Duel({ game: 'comet-keys', label: '☄️ Comet Keys', signIn: (why) => save.signIn(why).then((ok) => { if (ok) menu(); return ok; }),
    stop: () => { cancelAnimationFrame(raf); G = null; menu(); },
    options: [['len', 'How long?', LENGTHS, 'short']],
    puzzle: (o) => racePassage(o.len),
    about: (z) => `<p>📜 “${String(z).replace(/[&<>"]/g, '')}”</p>`,
    play: (z, d) => {
      const text = String(z || '').toLowerCase().replace(/[^a-z ,.]/g, '').slice(0, 400); if (!text) { duel.finish(-1); return; }
      let was = null; try { was = JSON.parse(localStorage.getItem(DKEY)); } catch (e) { /* */ } if (was?.at !== d.t0) was = null;
      if (was?.ms) { duelDone(was.ms); return; }   // finished, but the page closed before it was sent
      begin({ id: -4, kind: 'duel', w: 5, items: [], hearts: 1, cps: 1, text, t0: d.t0, name: d.name, typed: Array.isArray(was?.typed) ? was.typed.slice(0, text.length).map(String) : [] });
      G.wall = d.t0; keepDuel(); prompt(); hud(); toast(d.round > 1 ? `Round ${d.round}${d.rounds ? ` of ${d.rounds}` : ''}. Go!` : 'The clock is running. Go!', 2200);
    } });
  if (slot()) slot().innerHTML = duel.card();
  if (link) duel.open(link); else duel.start();
})().catch((e) => console.warn('duel', e));
menu();
