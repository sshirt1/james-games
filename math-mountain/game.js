// 🏔️ Math Mountain: the screens. Topics, problems and the save are in engine.js, lessons in lessons.js, pictures in pics.js.
// Signed-in players' rounds go to the database (supabase/math_mountain.sql), which checks the answers again and pays math Bricks.
import * as E from './engine.js';
import { LESSONS } from './lessons.js';
import { scratchPad } from './scratch.js';
import { $, esc, box, toast, note, good, oops, tada, confetti, say, canSay } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { accounts } from '../pinochle/js/cloudlogin.js';
const save = smallSave({ game: 'math_mountain', key: 'mathMountain.v1', empty: E.empty, merge: E.merge, changed: () => { if (!G && !L) menu(true); sendWaiting(); } });
const D = () => save.data, put = () => { D().st = D().st || Date.now(); save.put(); };
let G = null, L = null, coach = null;   // G: a round of problems, L: a lesson
// 📝 the scratch pad opens under the question: beside the keys on a wide screen, over them on an upright one
const pad = scratchPad({
  start: () => {
    const q = $('qcard').getBoundingClientRect(), a = ($('ans') || $('q')).getBoundingClientRect(), wide = q.width < innerWidth * .7 && innerWidth > innerHeight;
    const keys = $('play').querySelector('.acts').getBoundingClientRect().bottom, under = !wide && innerHeight - keys > 300;   // room under the keys too (an upright iPad)
    const y = Math.min((wide ? a : under ? { bottom: keys } : q).bottom + 10, innerHeight - 270); return wide ? { x: q.left + 8, y, w: q.width - 16, h: q.bottom - y - 8 } : { x: q.left, y, w: q.width, h: innerHeight - y - 8 };
  },
  changed: (on) => { document.body.classList.toggle('padon', on); $('play').querySelector('[data-a="pad"]')?.setAttribute('aria-pressed', on); },
});
const ping = (f, d, w) => { if (!D().set.mute) note(f, d, w); };
const show = (x) => String(x).replace(/-/g, '−');
const T = (id) => E.topic(id), starsOf = (id) => E.stars(D().tp[id]?.p || 0);
const badge = (id) => (E.mastered(D(), id) ? '🏅' : E.known(D(), id) && !D().tp[id]?.p ? '✔️' : '⭐'.repeat(starsOf(id)) + '☆'.repeat(3 - starsOf(id)));
const masteredN = () => E.TOPICS.filter((x) => E.mastered(D(), x.id)).length;
const today = () => E.day(), warmDone = () => D().days[today()] != null;

// ---- the start screen and the trail ----
function menu(stay) {
  const y = stay ? $('start').scrollTop : 0; G = L = null; pad.close(); document.body.classList.remove('prac'); $('start').hidden = false;
  const d = D(), next = E.nextStop(d), fresh = d.placed < 0 && !Object.keys(d.tp).length, fire = E.streak(d), m = masteredN();
  $('start').innerHTML = `<div class="card"><div class="logo">🏔️</div><h2>Math Mountain</h2><p>Learn a math idea, then practice it. Climb from counting all the way to the summit!</p>
    ${fresh ? '' : `<p class="stats">${fire ? `🔥 <b>${fire}</b> day${fire > 1 ? 's' : ''} in a row · ` : ''}🏅 <b>${m}</b> of ${E.TOPICS.length} stops</p>`}
    ${fresh ? '<button class="wide go" data-do="check">🧭 Find my spot</button><p><small>A quick check to start you at the right place.</small></p>' : next ? `<button class="wide go" data-t="${next}">▶️ Next: ${T(next).e} ${esc(T(next).name)}</button>` : '<button class="wide go" data-do="warm">🏔️ You reached the summit!</button>'}
    ${fresh ? '' : `<button class="wide warm ${warmDone() ? 'done' : ''}" data-do="warm">${warmDone() ? `☀️ Warm-up done today! ${'✅'}` : '☀️ Daily warm-up: 5 quick ones'}</button>`}
    <button class="wide" data-do="how" data-played="${m}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your climb is saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your climb and earn 🧱 Bricks</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="trail">${E.CAMPS.map((c, g) => ({ c, g })).reverse().map(({ c, g }) => `<section class="camp"><h3>${c}<small>${E.GRADES[g]}</small></h3><div class="stops">${E.TOPICS.filter((x) => x.g === g).map((x, k) => `<button class="stop ${E.mastered(d, x.id) ? 'm' : E.known(d, x.id) ? 'k' : ''} ${x.id === next ? 'nx' : ''}" style="--k:${k}" data-t="${x.id}"><i>${x.e}</i><b>${esc(x.name)}</b><span>${badge(x.id)}</span>${x.id === next ? '<em aria-label="You are here">🧗</em>' : ''}</button>`).join('')}</div></section>`).join('')}</div>
    <div class="card"><button class="sw" data-set="mute" role="switch" aria-checked="${!d.set.mute}">🔊 Sounds<b>${d.set.mute ? 'Off' : '✅ On'}</b></button>${fresh ? '' : '<button class="wide" data-do="check">🧭 Find my spot again</button>'}</div>`;
  $('start').scrollTop = y;
}
$('start').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.t) return stop(x.t); if (x.set) { D().set.mute = D().set.mute ? 0 : 1; D().st = Date.now(); save.put(); menu(true); ping(660, .12); return; }
  if (x.do === 'check') check(); if (x.do === 'warm') warm(); if (x.do === 'how') how(); if (x.do === 'learn') learn(); if (x.do === 'sign') signIn();
};
const signIn = async () => { if (await save.signIn('Your climb will be there on any device, and you earn 🧱 Bricks while you learn.') && !G && !L) menu(true); };
const how = () => box(`<h2>❓ How to play</h2><ol><li>Each <b>stop</b> on the mountain is one math idea, from counting at the bottom to 8th grade at the top.</li>
  <li>Tap a stop, then <b>📖 Learn it</b> to see how it works with pictures, or <b>✏️ Practice</b> to try ${E.ROUND} problems.</li>
  <li>Problems get harder when you get them right, and easier when you miss. Stuck? <b>💡 Show me</b> explains it step by step.</li>
  <li>Need to work it out? <b>📝 Pad</b> is scratch paper to write on. Drag a corner to make it bigger or smaller, and drag its top bar to move it.</li>
  <li>Get them right on the first try to earn ⭐. Three ⭐ and you <b>🏅 master</b> the stop!</li>
  <li>Come back each day for the <b>☀️ warm-up</b> and keep your 🔥 going.</li>
  <li>🧱 Signed in? You earn Bricks for right answers while you're learning a stop (up to 50 a day). Stops you already know, or that are far below your level, don't pay.</li>
  <li>🧭 <b>Find my spot</b> starts you at the right grade. You can pick any stop you like.</li></ol>`, [['👍 Got it', null, 'go']]);

// a stop: learn it or practice it
function stop(id) {
  const t = T(id), st = D().tp[id] || {}, p = st.p || 0, lesson = LESSONS[id];
  box(`<div class="big">${t.e}</div><h2>${esc(t.name)}</h2><p>${E.GRADES[t.g]} · ${E.CAMPS[t.g]}</p><p class="badge">${badge(id)}</p>
    <div class="pbar"><i style="width:${p}%"></i></div><p><small>${st.m ? '🏅 Mastered! Practice any time.' : E.known(D(), id) && !p ? '✔️ Find my spot says you know this. Practice to master it!' : p ? `${p} of 100 on the way to 🏅` : 'New stop!'}</small></p>`,
    [...(lesson ? [[st.l || p ? '📖 Learn it again' : '📖 Learn it', () => lessonStart(id), st.l || p ? '' : 'go']] : []), ['✏️ Practice', () => round(id), st.l || p || !lesson ? 'go' : ''], ['🏔️ Back to the mountain', null]]);
}

// ---- 📖 a lesson ----
function lessonStart(id) { pad.close(); L = { id, i: 0, ok: false }; G = null; $('start').hidden = true; if (!D().tp[id]?.l) { D().tp[id] = { ...(D().tp[id] || {}), l: 1 }; put(); } drawLesson(); }
function drawLesson() {
  const s = LESSONS[L.id][L.i], last = L.i === LESSONS[L.id].length - 1, t = T(L.id); L.ok = !s.try;
  $('title').textContent = `📖 ${t.e} ${t.name}`; $('hud').textContent = `${L.i + 1}/${LESSONS[L.id].length}`; $('dots').innerHTML = '';
  $('play').className = 'lesson';
  $('play').innerHTML = `<div class="slide"><div class="say">${s.say}${canSay() ? ' <button class="hear" data-a="hear" aria-label="Read it to me">🔊</button>' : ''}</div>${s.pic || ''}
    ${s.try ? `<div class="try"><p class="tq">${show(s.try.q)}</p><div class="ops">${s.try.ch.map((c) => `<button data-c="${esc(c)}">${show(c).replace('R', ' R ')}</button>`).join('')}</div></div>` : ''}</div>
    <div class="nav"><button class="btn" data-a="prev" ${L.i ? '' : 'disabled'}>◀️ Back</button><button class="btn go" data-a="next" ${L.ok ? '' : 'disabled'}>${last ? '✏️ Practice now' : '▶️ Next'}</button></div>`;
}
function lessonTap(b) {
  const x = b.dataset;
  if (x.a === 'hear') return say(b.closest('.say').textContent.replace('🔊', '').replace(/−/g, ' minus ').replace(/×/g, ' times ').replace(/÷/g, ' divided by '));
  if (x.c != null) { const s = LESSONS[L.id][L.i]; if (E.clean(x.c) === E.clean(s.try.ans)) { b.classList.add('yes'); good(); L.ok = true; $('play').querySelector('[data-a="next"]').disabled = false; $('play').querySelectorAll('[data-c]').forEach((e) => { e.disabled = true; }); toast('✅ Yes!'); } else { b.classList.add('no'); b.disabled = true; oops(); toast('Not quite. Look at the picture and try again!', 2200); } return; }
  if (x.a === 'prev' && L.i) { L.i--; return drawLesson(); }
  if (x.a === 'next' && L.ok) { if (L.i < LESSONS[L.id].length - 1) { L.i++; ping(520, .08); return drawLesson(); } const id = L.id; L = null; round(id); }
}

// ---- ✏️ a round of problems (practice, ☀️ warm-up or 🧭 find my spot) ----
// G: { kind: 'topic' | 'warm' | 'check', id, n: problems done, of, tier, run (+right / −wrong in a row), p: the problem, typed, tries, shown, right, items, list }
function round(id) {
  L = null; const st = D().tp[id]; G = { kind: 'topic', id, n: 0, of: E.ROUND, tier: E.startTier(st, E.known(D(), id)), run: 0, right: 0, items: [], t0: Date.now(), p0: st?.p || 0 };
  window.jgUsage?.start(); $('start').hidden = true; next();
}
function warm() { L = null; G = { kind: 'warm', id: 'warmup', n: 0, of: E.WARM, list: E.warmup(D()), right: 0, items: [], t0: Date.now() }; window.jgUsage?.start(); $('start').hidden = true; next(); }
// 🧭 the check shows no helping pictures, but keeps the ones a question is about ("How many?", "How much is colored?"): those have no numbers
const noHelp = (p) => (/\d/.test(p.q) ? { ...p, pic: null } : p);
function next() {
  if (!G) return; if (G.kind !== 'check' && G.n >= G.of) return finish();
  G.p = G.kind === 'topic' ? E.make(G.id, G.tier) : G.kind === 'warm' ? G.list[G.n] : noHelp(E.make(G.t, 2));
  G.typed = ''; G.tries = 0; G.shown = false; G.done = false; G.no = []; pad.fresh(); draw();
}
const KEYS = (p) => { const k = E.keysFor(p.t); return ['7', '8', '9', '4', '5', '6', '1', '2', '3', k.includes('.') ? '.' : k.includes('-') ? '-' : k.includes('R') ? 'R' : '', '0', '⌫']; };
function draw() {
  const { p } = G, t = T(p.t);
  $('title').textContent = G.kind === 'warm' ? '☀️ Warm-up' : G.kind === 'check' ? '🧭 Find my spot' : `${t.e} ${t.name}`; $('hud').textContent = G.kind === 'topic' ? ['', 'Easy', 'Medium', 'Hard'][p.tier] : G.kind === 'check' ? E.CAMPS[t.g] : '';
  $('dots').innerHTML = Array.from({ length: G.kind === 'check' ? G.n + 1 : G.of }, (_, i) => `<i class="${i < G.n ? 'on' : i === G.n ? 'now' : ''}"></i>`).join('');   // the check has no set length: one dot a question so far
  const tap = t.kind === 'tap' && p.ch;
  $('play').className = 'prob';
  $('play').innerHTML = `<div class="qcard ${G.done ? 'ok' : ''}" id="qcard"><p class="q" id="q">${show(p.q)}${canSay() && t.g < 2 ? ' <button class="hear" data-a="hear" aria-label="Read it to me">🔊</button>' : ''}</p>${p.pic || ''}
      ${tap ? '' : `<div class="ans ${G.typed ? '' : 'empty'}" id="ans" aria-live="polite">${G.typed ? show(G.typed).replace('R', ' R ') : '?'}</div>`}
      <div class="how" id="how" ${G.shown ? '' : 'hidden'}>${(G.shown === 'ans' || p.how.length < 2 ? p.how : p.how.slice(0, -1)).map((h) => `<p>${show(h)}</p>`).join('')}${G.shown === 'ans' ? `<p class="answer">The answer is <b>${show(p.ans).replace('R', ' R ')}</b></p>` : ''}</div></div>
    ${tap ? `<div class="ops big">${p.ch.map((c) => `<button data-c="${c}" ${G.no?.includes(c) ? 'class="no" disabled' : ''}>${show(c)}</button>`).join('')}</div>` : `<div class="pad" id="pad">${KEYS(p).map((k) => (k ? `<button class="key ${k === '⌫' ? 'del' : ''}" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k === '-' ? 'Minus sign' : k === 'R' ? 'Remainder' : k === '.' ? 'Point' : k}">${k === '-' ? '−' : k === 'R' ? 'R' : k}</button>` : '<span></span>')).join('')}</div>`}
    <div class="acts">${G.kind === 'check' ? '<button class="btn" data-a="skip">🤷 I don\'t know</button>' : `<button class="btn" data-a="hint" ${G.shown ? 'disabled' : ''}>💡 Show me</button>`}${G.coach ? '' : `<button class="btn padb" data-a="pad" aria-label="Scratch pad" aria-pressed="${pad.on}">📝 Pad</button>`}${G.shown === 'ans' ? '<button class="btn go" data-a="go">▶️ Next</button>' : tap ? '' : '<button class="btn go" id="ok" data-a="ok">✅ Check</button>'}</div>`;
}
function type(k) {
  if (!G || G.shown === 'ans' || G.wait) return; const t = G.typed;
  if (k === '⌫') G.typed = t.slice(0, -1); else if (t.length >= 10) return; else if (k === '-') G.typed = t.startsWith('-') ? t.slice(1) : '-' + t;
  else if (k === '.') { if (!t.replace(/^-/, '').split('R').at(-1).includes('.')) G.typed = (t === '' || t === '-' ? t + '0' : t) + '.'; } else if (k === 'R') { if (t && !t.includes('R') && !t.includes('.')) G.typed = t + 'R'; } else G.typed = t + k;
  ping(700 + 30 * G.typed.length, .04); const a = $('ans'); if (a) { a.textContent = G.typed ? show(G.typed).replace('R', ' R ') : '?'; a.classList.toggle('empty', !G.typed); }
}
// the first answer is the one that counts (and the one the database sees)
function answer(v) {
  if (!G || G.wait || G.shown === 'ans') return; const { p } = G; if (v == null || v === '' || E.clean(v) == null) { toast(p.op === 'divr' ? 'Type the answer, then R and what’s left over.' : 'Type your answer first.'); return; }
  const ok = E.right(p, v), first = G.tries === 0 && !G.shown;
  if (first) { G.items.push([p.t, p.op, p.a, p.b, E.clean(v)]); if (ok) G.right++; if (G.kind === 'topic') score(ok); if (G.kind === 'check') E.checkAnswer(G, ok); }
  if (ok) {
    good(); G.wait = true; G.done = true; const c = $('qcard'); c?.classList.add('ok'); if (first) confetti(8); toast(first ? pick(['✅ Right!', '🎉 Yes!', '⭐ Great!', '👏 Nice!', '💪 You got it!']) : '✅ That’s it!', 900);
    setTimeout(() => { if (!G) return; G.wait = false; if (G.kind !== 'check') G.n++; if (G.coach) return tip(); nextCheck(); }, 950); return;
  }
  G.tries++; oops(); const q = $('qcard'); q?.classList.remove('shake'); void q?.offsetWidth; q?.classList.add('shake');
  if (G.kind === 'check') { nextCheck(); return; }
  if (G.tries >= 2) { G.shown = 'ans'; draw(); toast('Here’s how it works.', 1600); return; }
  G.typed = ''; if (!G.shown) { G.shown = true; } draw(); toast('Not quite. Read the help and try again!', 2200);
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function score(ok) {
  const st = (D().tp[G.id] ||= { p: 0, tr: 1, r: 0 }), was = st.p; st.p = E.score(st.p || 0, G.p.tier, ok);
  G.run = ok ? Math.max(0, G.run) + 1 : Math.min(0, G.run) - 1; [G.tier, G.run] = E.nextTier(G.tier, G.run); st.tr = G.tier;
  if (st.p >= 100 && was < 100 && !st.m) { st.m = Date.now(); G.newM = true; } put();
}
function nextCheck() {
  if (G.kind !== 'check') return next();
  if (E.checkNext(G) == null) return checkDone(); next();
}
function tapAct(b) {
  const x = b.dataset;
  if (x.a === 'hear') return say(G.p.q.replace(/<[^>]+>/g, '').replace(/−/g, ' minus ').replace(/×/g, ' times ').replace(/÷/g, ' divided by ').replace('= ?', 'equals what?'));
  if (x.k) return type(x.k); if (x.c != null) { if (b.disabled) return; const ok = E.right(G.p, x.c); b.classList.add(ok ? 'yes' : 'no'); if (!ok) (G.no ||= []).push(x.c); return answer(x.c); }
  if (x.a === 'pad') return pad.toggle();
  if (x.a === 'ok') return answer(G.typed); if (x.a === 'go') { G.n++; return next(); }
  if (x.a === 'hint' && !G.shown) { G.shown = true; draw(); ping(880, .15); }   // a hint first means it doesn't count as right the first time
  if (x.a === 'skip') { E.checkAnswer(G, false, true); nextCheck(); }
}
$('play').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (L) return lessonTap(b); if (G) { if (G.coach && !coachOK(b)) return; tapAct(b); } };
addEventListener('keydown', (e) => {
  if (!G || $('dlg').open || document.getElementById('cloudLogin') || !$('start').hidden || e.ctrlKey || e.metaKey || e.altKey || G.coach) return;
  const k = e.key; if (/^[0-9]$/.test(k) || k === '.') type(k); else if (k === '-' && E.keysFor(G.p.t).includes('-')) type('-'); else if ((k === 'r' || k === 'R') && E.keysFor(G.p.t).includes('R')) type('R'); else if (k === 'Backspace') { e.preventDefault(); type('⌫'); } else if (k === 'Enter') { e.preventDefault(); if (G.shown === 'ans') { G.n++; next(); } else answer(G.typed); }
});
$('back').onclick = () => { if (G?.coach) return coach.exit(); if (G?.kind === 'check' && G.n > 0) return box('<h2>Stop the check?</h2><p>You can find your spot again any time.</p>', [['🏔️ Yes, stop', () => { G = null; pad.close(); menu(); }], ['▶️ Keep going', null, 'go']]); if (G && G.n > 0 && G.n < G.of) return box('<h2>Stop this round?</h2><p>What you got right so far still counts.</p>', [['🏔️ Yes, stop', () => { const g = G; G = null; report(g); menu(); }], ['▶️ Keep going', null, 'go']]); menu(); };

// ---- the end of a round ----
function finish() {
  const g = G; G = null; pad.close(); tada(); confetti(g.right >= g.of - 1 ? 60 : 25);
  if (g.kind === 'warm') { D().days[today()] = Math.max(D().days[today()] || 0, g.right); put(); report(g); const s = E.streak(D());
    return box(`<div class="big">☀️</div><h2>Warm-up done!</h2><p><b>${g.right} of ${g.of}</b> right on the first try</p><p class="fire">🔥 ${s} day${s > 1 ? 's' : ''} in a row</p><p><small>Come back tomorrow to keep it going!</small></p>`, [['▶️ Keep climbing', () => { const n = E.nextStop(D()); if (n) stop(n); else menu(); }, 'go'], ['🏔️ The mountain', () => menu()]]); }
  const id = g.id, st = D().tp[id]; st.r = (st.r || 0) + 1; put(); report(g);
  const nx = E.nextStop(D()), s = E.stars(st.p), was = E.stars(g.p0);
  box(`<div class="big">${g.newM ? '🏅' : T(id).e}</div><h2>${g.newM ? 'You mastered it!' : g.right >= g.of - 1 ? 'Awesome!' : g.right >= g.of / 2 ? 'Nice work!' : 'Good practice!'}</h2><p><b>${g.right} of ${g.of}</b> right on the first try</p>
    <p class="badge">${'⭐'.repeat(s)}${'☆'.repeat(3 - s)}${s > was ? ' <b>New star!</b>' : ''}</p><div class="pbar"><i style="width:${st.p}%"></i></div><p><small>${st.m ? `🏅 ${esc(T(id).name)} is mastered!` : `${st.p} of 100 on the way to 🏅`}</small></p>`,
    [...(g.newM && nx ? [[`▶️ Next stop: ${T(nx).e} ${esc(T(nx).name)}`, () => stop(nx), 'go']] : [['🔁 Practice again', () => round(id), 'go']]), ...(g.right < g.of / 2 && LESSONS[id] ? [['📖 See the lesson again', () => lessonStart(id)]] : []), ['🏔️ The mountain', () => menu()]]);
}

// ---- 🧭 find my spot ----
function check() {
  box(`<div class="big">🧭</div><h2>What grade are you in?</h2><p>Then a few quick problems find the best place to start. It's fine to say "I don't know"!</p><div class="grades">${E.GRADES.map((g, i) => `<button data-g="${i}">${i ? g.replace(' grade', '') : 'K'}</button>`).join('')}<button data-g="3" class="wide2">🙂 Grown-up or not sure</button></div>`, [['🏔️ Not now', null]]);
  $('dlg').querySelector('.grades').onclick = (e) => { const g = e.target.closest('[data-g]')?.dataset.g; if (g == null) return; $('dlg').close(); D().grade = +g; put(); L = null; G = { kind: 'check', ...E.checkStart(+g), right: 0, items: [] }; E.checkNext(G); window.jgUsage?.start(); $('start').hidden = true; next(); };
}
function checkDone() {
  const g = G, { placed, pk, pf } = E.checkResult(g); G = null; pad.close(); tada(); Object.assign(D(), { placed, pk, pf, pt: Date.now() }); put(); place(placed); report(g);
  const nx = E.nextStop(D()), k = pk.length, s = k === 1 ? '' : 's', note = '<p><small>It\'s only a place to start: practice shows what you really know, and you can pick any stop on the mountain.</small></p>';
  if (!nx) return box(`<div class="big">🏔️</div><h2>You reached the summit!</h2><p>You got every problem right, all the way to 8th grade. The ${k} stop${s} you got right ${k === 1 ? 'is' : 'are'} marked ✔️.</p>${note}`, [['🏔️ See the mountain', () => menu(), 'go']]);
  box(`<div class="big">🧗</div><h2>Your spot: ${E.GRADES[T(nx).g]}</h2><p>${k ? `You got ${k} stop${s} right, so ${k === 1 ? 'it\'s' : 'they\'re'} marked ✔️.` : 'Start right at the bottom of the mountain!'}</p><p>Your first stop is <b>${T(nx).e} ${esc(T(nx).name)}</b>.</p>${note}`,
    [['▶️ Let\'s go!', () => stop(nx), 'go'], ['🏔️ See the mountain', () => menu()]]);
}

// ---- 🧱 sending rounds to the database (signed in only). A round that can't be sent waits on the device (up to 6). ----
const WAIT = 'mathMountain.waiting';
const waiting = () => { try { return JSON.parse(localStorage.getItem(WAIT)) || []; } catch (e) { return []; } };
const keepWaiting = (w) => { try { localStorage.setItem(WAIT, JSON.stringify(w.slice(-6))); } catch (e) { /* private mode */ } };
async function rpc(fn, args) { const a = await accounts(); if (!a?.account.user || a.account.user.id !== save.user()?.id) throw new Error('signed out'); const { data, error } = await a.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
function report(g) {
  if (!save.user() || !g?.items?.length || g.coach) return; const items = g.items.filter((x) => x[4] !== '').slice(0, 12); if (!items.length) return;
  const mastered = E.TOPICS.filter((x) => E.mastered(D(), x.id)).map((x) => x.id);
  const r = { p_topic: g.kind === 'topic' ? g.id : g.kind === 'warm' ? 'warmup' : 'check', p_items: items, p_mastered: mastered, p_warm: g.kind === 'warm', who: save.user().id };
  if (g.kind === 'check') return;   // the check pays nothing: it only finds the spot
  rpc('math_mountain_report', strip(r)).catch(() => keepWaiting([...waiting(), r]));
}
const strip = ({ who, ...r }) => r;
let sending = false;
async function sendWaiting() {
  if (sending || !save.user()) return; const w = waiting(); if (!w.length) return; sending = true; const left = [];
  for (const r of w) { if (r.who !== save.user().id) continue; try { await rpc('math_mountain_report', strip(r)); await new Promise((ok) => setTimeout(ok, 2500)); } catch (e) { left.push(r); } }
  keepWaiting(left); sending = false;
}
function place(at) { if (save.user()) rpc('math_mountain_place', { p_grade: at }).catch(() => {}); }

// ---- 🎓 Learn to play: one problem with the keypad, then a stop ----
function learn() {
  coach ||= new window.JGCoach({ name: '🏔️ Math Mountain', avoid: '#qcard, #pad', onExit: () => { coach.close(); G = null; menu(); } });
  pad.close(); L = null; G = { kind: 'coach', id: 'add20', n: 0, of: 1, tier: 1, run: 0, right: 0, items: [], coach: 1 }; document.body.classList.add('prac'); $('start').hidden = true;
  G.p = { t: 'add20', tier: 1, op: 'add', a: '3', b: '4', ans: '7', q: '3 + 4 = ?', how: ['Start at 4, then count on 3: 5, 6, 7.'] }; G.typed = ''; G.tries = 0; G.shown = false; draw(); tip();
}
function coachOK(b) {
  const want = G.typed === '' ? '7' : 'ok'; if (b.dataset.a === 'hint') return true;
  if ((want === '7' && b.dataset.k === '7') || (want === 'ok' && b.dataset.a === 'ok')) { setTimeout(tip, 50); return true; }
  toast(want === '7' ? 'Tap the glowing 7' : 'Tap ✅ Check', 1500); return false;
}
function tip() {
  if (!G?.coach) return; const at = { where: innerWidth < 900 ? 'top' : undefined };
  if (G.n >= 1 || G.wait) return coach.done({ title: '🎉 You got it!', body: '<p>Each stop on the mountain is one math idea. Tap a stop to <b>📖 learn it</b> with pictures, then <b>✏️ practice</b>. Get it right the first time for ⭐!</p>', buttons: [['▶️ Play for real', () => { coach.close(); G = null; document.body.classList.remove('prac'); menu(); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] });
  if (!G.typed) return coach.show({ key: 'a', ...at, step: '1/2', title: 'Type the answer', body: '<p>3 + 4 makes <b>7</b>. Tap <b>7</b> on the keys.</p><p><small>Stuck on a real one? 💡 Show me explains it.</small></p>', point: '[data-k="7"]' });
  coach.show({ key: 'b', ...at, step: '2/2', title: 'Check it!', body: '<p>Tap <b>✅ Check</b>.</p>', point: '#ok' });
}
menu();
sendWaiting();
{ const go = new URLSearchParams(location.search).get('stop'); if (go && T(go)) stop(go); }   // ?stop=decmul opens a stop (handy for links from a teacher or parent)
