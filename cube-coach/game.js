// 🧩 Cube Coach: the screens. All the cube thinking is in engine.js; cube3d.js draws the cube.
import * as E from './engine.js';
import { CubeView, HOME_VIEW } from './cube3d.js';

const $ = (id) => document.getElementById(id);
const KEY = 'cubeCoach.v1', SET = 'cubeCoach.v1.set';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };

// ---- colors ----
const PAINT = { white: '#fbfbff', yellow: '#ffd60a', green: '#12b24a', blue: '#1f62e6', red: '#d8142f', orange: '#ff8a1f', pink: '#ff7ac0', purple: '#8a3ffc', black: '#3a3a46', silver: '#b8c0cc' };
const LETTER = { white: 'W', yellow: 'Y', green: 'G', blue: 'B', red: 'R', orange: 'O', pink: 'P', purple: 'V', black: 'K', silver: 'S' };
const DARK = new Set(['green', 'blue', 'red', 'purple', 'black']);
const USUAL = { U: 'white', F: 'green', R: 'red', B: 'blue', L: 'orange', D: 'yellow' };
const settings = { talk: false, abc: false, wins: 0, ...(read(SET) || {}) };
const saveSettings = () => write(SET, settings);

let G = null;          // the cube being solved (saved after every tap)
let P = null;          // 🎓 practice: { real, step }
let coach = null;
const name = (c) => (G?.scheme || USUAL)[c];
const chip = (c, word) => `<span class="chip" style="background:${PAINT[name(c)]};color:${DARK.has(name(c)) ? '#fff' : '#2b2140'}">${word || name(c)}</span>`;
const paints = () => Object.fromEntries(E.FACES.map((f) => [f, PAINT[name(f)]]));
const letters = () => (settings.abc ? Object.fromEntries(E.FACES.map((f) => [f, LETTER[name(f)]])) : null);
const inks = () => Object.fromEntries(E.FACES.map((f) => [f, DARK.has(name(f)) ? '#fff' : 'rgba(0,0,0,.7)']));

// ---- saving and going back ----
const pack = (g) => ({ ...g, col: g.col.map((c) => c || '.').join('') });
const unpack = (g) => ({ ...g, col: [...g.col].map((c) => (c === '.' ? null : c)) });
let hist = [];
const save = () => { if (!P && G) write(KEY, { v: 1, g: pack(G), hist: hist.slice(-30) }); };
// Every tap goes through here: remember how it was (for ↩️ Back), change it, draw it.
function step(change) { hist.push(pack(G)); change(); G.at = Date.now(); save(); render(); }
function back() { if (!hist.length) return openStart(); G = unpack(hist.pop()); save(); render(); }

// ---- the plan ----
const fresh = (scheme) => ({ stage: 1, col: E.known(1), phase: 'setup', scheme: scheme || { ...USUAL }, q: [], qi: 0, turns: 0 });
const yellowPlusDone = () => E.SHAPES.plus.on.every(([x, z]) => G.col[E.at(x, 1, z, 'U')] === 'D');
function begin(stage) { G.stage = stage; G.phase = 'intro'; G.q = []; G.qi = 0; }
// Work out what to ask or show next.
function plan() {
  G.q = []; G.qi = 0; G.cs = null; G.place = null; G.options = null;
  const s = G.stage;
  if (s <= 3) {
    if (s === 3 && E.middle(G.col, 'U') === 'U') return doMoves(['z2'], 'plan');
    const cs = E.nextPiece(G.col, s);
    if (!cs) return begin(s + 1);
    G.cs = cs; G.phase = 'find';
  } else if (s === 4) { if (yellowPlusDone()) return begin(5); G.phase = 'shape'; } else {
    const q = E.nextAsk(G.col, s);
    if (q.stuck) { G.phase = 'oops'; return undefined; }
    if (q.spin) return doMoves([q.spin], 'plan');
    if (q.place != null) { G.place = q.place; G.options = q.options; G.phase = 'color'; return undefined; }
    G.col = q.col;
    const moves = E.solveTop(G.col, s);
    if (!moves.length) return s === 5 ? begin(6) : win();
    return doMoves(moves, 'check');
  }
  return undefined;
}
function doMoves(moves, then) { G.q = moves; G.qi = 0; G.then = then; G.phase = 'do'; }
function afterCheck() {
  if (G.stage === 6) return win();
  if (G.stage === 5) { G.col = E.known(6, E.middle(G.col, 'F')); return begin(6); }
  if (G.stage === 4) { G.col = E.known(5, E.middle(G.col, 'F')); return begin(5); }
  return plan();
}
function win() { G.phase = 'win'; if (!P) { settings.wins++; saveSettings(); } }

// ---- words ----
const MOVES = {
  R: ['Turn the <b>right</b> side <b>up</b>', '⬆️'], "R'": ['Turn the <b>right</b> side <b>down</b>', '⬇️'],
  L: ['Turn the <b>left</b> side <b>down</b>', '⬇️'], "L'": ['Turn the <b>left</b> side <b>up</b>', '⬆️'],
  U: ['Turn the <b>top</b> row to the <b>left</b>', '⬅️'], "U'": ['Turn the <b>top</b> row to the <b>right</b>', '➡️'],
  D: ['Turn the <b>bottom</b> row to the <b>right</b>', '➡️'], "D'": ['Turn the <b>bottom</b> row to the <b>left</b>', '⬅️'],
  F: ['Turn the <b>front</b> <b>like a clock</b>', '↻'], "F'": ['Turn the <b>front</b> <b>backwards</b>, not like a clock', '↺'],
};
function sayMove(m, col) {
  const after = E.turn(col, m);
  if (m === 'z2') return ['Flip the <b>whole cube</b> over', `${chip('U')} goes to the bottom. Keep ${chip(E.middle(after, 'F'))} in front.`];
  if (m[0] === 'y') return [`Spin the <b>whole cube</b> so ${chip(E.middle(after, 'F'))} is in front`, 'Don\'t turn any rows. Just spin all of it.'];
  const two = m[1] === '2', [t, e] = MOVES[two ? m[0] : m];
  return [two ? `${t}, <b>2 times</b> ${e}${e}` : `${t} ${e}`, ''];
}
const holdLine = (col) => `<p class="hold">Hold it with ${chip(E.middle(col, 'U'))} on top and ${chip(E.middle(col, 'F'))} in front.</p>`;
const pieceHTML = (cs) => `<span class="piece" aria-hidden="true">${cs.map((c) => `<b style="background:${PAINT[name(c)]};color:${DARK.has(name(c)) ? '#fff' : '#2b2140'}">${settings.abc ? LETTER[name(c)] : ''}</b>`).join('')}</span>`;
const list = (cs) => cs.map((c) => chip(c)).join(cs.length === 2 ? ' and ' : ' ');
const stepName = (s) => ({ 1: `${cap(name('U'))} plus`, 2: `${cap(name('U'))} side`, 3: 'Middle row', 4: `${cap(name('D'))} plus`, 5: 'Match the sides', 6: 'Last corners' }[s]);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const INTRO = {
  1: () => `Let's make a ${chip('U')} plus on top. We'll bring home 4 little pieces, one at a time.`,
  2: () => `Now the 4 ${chip('U')} corners. Then your whole top will be ${chip('U')}!`,
  3: () => 'Next we flip the cube over and fill in the middle row.',
  4: () => `Now a ${chip('D')} plus on top. The sides won't match yet, and that's okay.`,
  5: () => 'Let\'s make the plus match the color on every side.',
  6: () => 'Only the corners are left! Your cube will look messy in the middle of this. Don\'t worry, it comes back!',
};

// ---- drawing ----
const main = new CubeView($('cv')), mini = new CubeView($('mineCv')), logo = new CubeView($('logo'));
let look = 'front', dragged = false, stepAt = 0, scene = null;
const VIEWS = { front: HOME_VIEW, back: { yaw: -0.6 + Math.PI, pitch: 0.5 }, under: { yaw: -0.6, pitch: -0.6 } };
function setLook(v) { look = v; dragged = false; renderLook(); }
function renderLook() {
  const can = G && !P && ['find', 'check', 'confirm', 'hold'].includes(G.phase);
  $('stage').classList.toggle('looks', !!can);
  $('look').innerHTML = can ? ['front', 'back', 'under'].map((v) => `<button data-look="${v}" class="${look === v && !dragged ? 'on' : ''}">${{ front: '👀 Front', back: '👀 Back', under: '👀 Under' }[v]}</button>`).join('') : '';
}
$('look').addEventListener('click', (e) => { const b = e.target.closest('[data-look]'); if (b) setLook(b.dataset.look); });

const btn = (act, html, cls = '') => `<button data-act="${act}" class="${cls}">${html}</button>`;
const backBtn = () => (P ? '' : btn('back', '↩️ Back', 'wee'));
function render() {
  $('start').hidden = true;
  $('title').textContent = G.phase === 'win' ? '🧩 Cube Coach' : G.phase === 'setup' || G.phase === 'mids' || G.phase === 'where' ? '🧩 Cube Coach' : `${G.stage}. ${stepName(G.stage)}`;
  $('steps').innerHTML = [1, 2, 3, 4, 5, 6].map((s) => `<i class="${G.phase === 'win' || s < G.stage ? 'done' : s === G.stage ? 'now' : ''}"></i>`).join('');
  const ph = G.phase, wide = ph === 'where' || ph === 'shape';
  $('main').classList.toggle('wide', wide);
  stepAt = performance.now(); if (ph !== 'confirm') { look = 'front'; dragged = false; } renderLook();   // stay where they tapped until they say yes
  $('mine').hidden = !P; document.body.classList.toggle('prac', !!P);
  scene = { col: G.col, marks: new Map() };
  let h = '';
  if (ph === 'setup') {
    h = `<h2>Hold your cube like this</h2><p>Look at the <b>middle</b> squares. ${chip('U')} on top, ${chip('F')} in front, ${chip('R')} on the right.</p>
      <div class="row">${btn('setupOk', '👍 Mine is like this', 'go')}${btn('mids', '🎨 My colors are different')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'mids') {
    const f = E.FACES[G.mid], used = E.FACES.slice(0, G.mid).map((x) => G.scheme[x]);
    const where = { U: 'on top', F: 'in front', R: 'on the right', B: 'on the back', L: 'on the left', D: 'on the bottom' }[f];
    scene.col = G.col.map((c, i) => (E.CENTER[f] === i || G.mid <= E.FACES.indexOf(c) ? null : c)); scene.marks.set(E.CENTER[f], 'ask');
    if (f === 'B') look = 'back'; if (f === 'D') look = 'under'; if (f === 'L') scene.view = { yaw: 0.6, pitch: 0.5 };
    h = `<h2>What color is the middle square ${where}?</h2><p class="hold">Keep holding it the same way.</p><div class="cols">${Object.keys(PAINT).filter((c) => !used.includes(c)).map((c) => `<button data-mid="${c}" style="background:${PAINT[c]};color:${DARK.has(c) ? '#fff' : '#2b2140'}">${c}</button>`).join('')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'where') {
    const cards = [[1, 'All mixed up', ''], [2, stepName(1), 'the sides match too'], [3, stepName(2), 'the row under it matches'], [4, 'Two rows done', ''], [5, stepName(4), 'and two rows done'], [6, 'Only corners left', '']];
    h = `<h2>Which one looks most like yours?</h2><p class="hold">Gray squares can be any color. Not sure? Pick the first one.</p>
      <div class="pics">${cards.map(([s, t, sm]) => `<button data-stage="${s}"><canvas data-pic="${s}"></canvas>${t}${sm ? `<small>${sm}</small>` : ''}</button>`).join('')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'hold') {
    h = `<h2>Hold your cube like this</h2><p>${chip(E.middle(G.col, 'U'))} middle on top, ${chip(E.middle(G.col, 'F'))} middle in front.</p>
      <div class="row">${btn('intro', '👍 Got it', 'go')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'intro') {
    const goal = E.known(G.stage + 1, 'F'); scene = { col: goal, marks: new Map() };
    h = `<h2>Step ${G.stage}: ${stepName(G.stage)}</h2><p>${INTRO[G.stage]()}</p><p class="hold">This is what we're making.</p>
      <div class="row">${btn('plan', "▶️ Let's go", 'go')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'find') {
    const c = E.askColor(G.cs), spots = E.spotsFor(G.col, G.stage); for (const i of spots) scene.marks.set(i, 'spot'); scene.tap = spots;
    const home = E.homeOf(G.col, G.cs, c);
    h = `<div class="who"><div>${pieceHTML(G.cs)}</div><div><h2>Find the ${list(G.cs)} piece</h2></div></div>
      <p><b>Tap the spot</b> where its ${chip(c)} square is. ${P ? '' : 'Look on the 👀 back and 👀 under too.'}</p>${holdLine(G.col)}
      ${P ? '' : `<div class="row">${spots.includes(home) ? btn('already', '✨ It\'s already home') : ''}${btn('oops', '🙈 Can\'t find it', 'wee')}${backBtn()}</div>`}`;
  } else if (ph === 'confirm') {
    scene.marks.set(G.place, 'ring'); for (const j of E.MATES[G.place]) scene.marks.set(j, 'ring');
    h = `<div class="who"><div>${pieceHTML(G.cs)}</div><div><h2>Is it right here on yours?</h2></div></div><p>Check that ${G.cs.length === 3 ? 'all 3 colors match' : 'both colors match'}.</p>
      <div class="row">${btn('yes', '👍 Yes!', 'go')}${btn('back', '👎 No, let me pick again')}</div>`;
  } else if (ph === 'do') {
    const m = G.q[G.qi], [t, sub] = sayMove(m, G.col); scene.move = m;
    h = `<h2>${t}</h2>${sub ? `<p>${sub}</p>` : holdLine(G.col)}
      ${G.q.length > 1 ? `<div id="dots" role="img" aria-label="Turn ${G.qi + 1} of ${G.q.length}">${G.q.map((_, k) => `<i class="${k < G.qi ? 'd' : k === G.qi ? 'n' : ''}"></i>`).join('')}</div>` : ''}
      <div class="row">${btn('did', '✅ Did it!', 'go')}</div><div class="row">${P ? '' : btn('back', '↩️ Back one', 'wee') + btn('oops', '🙈 I got lost', 'wee')}</div>`;
  } else if (ph === 'check') {
    h = `<h2>${G.stage === 6 ? 'Is it solved?' : 'Does yours look like this?'}</h2><p>${G.stage === 6 ? 'Every side should be one color!' : 'Gray squares can be any color.'}</p>
      <div class="row">${btn('checkOk', G.stage === 6 ? '🎉 Yes!' : '👍 Yes!', 'go')}${btn('oops', '🙈 Mine is different')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'shape') {
    h = `<h2>Look at the top. Which picture is it like?</h2><p class="hold">Keep ${chip('U')} on the bottom. Only look for ${chip('D')} on the 4 edge squares, not the corners. Yours may be turned a different way.</p>
      <div class="pics four">${[['dot', 'Just the middle'], ['corner', 'A bent line'], ['line', 'A straight line'], ['plus', 'A plus already!']].map(([k, t]) => `<button data-shape="${k}"><canvas data-top="${k}"></canvas>${t}</button>`).join('')}</div>
      <div class="row">${btn('odd', '🤔 None of these', 'wee')}${backBtn()}</div>`;
  } else if (ph === 'spinShape') {
    scene.col = E.shapeCols(G.col, G.shape).map((c, i) => (E.PLACES[i].p[1] === 1 ? c : c === 'U' ? 'U' : null));
    scene.view = { yaw: 0, pitch: 0.95 };
    h = `<h2>Spin your <b>whole cube</b> until the top looks just like this</h2><p>${G.shape === 'corner' ? 'The bent line goes in the <b>back left</b>.' : 'The line goes <b>side to side</b>.'} Then tap the color of the middle square <b>in front</b>.</p>
      <div class="cols">${['F', 'R', 'B', 'L'].map((f) => colorBtn(f)).join('')}</div><div class="row">${backBtn()}</div>`;
  } else if (ph === 'color') {
    scene.marks.set(G.place, 'ask');
    h = `<h2>What color is the <b>?</b> square on yours?</h2>${holdLine(G.col)}
      <div class="cols">${G.options.map((c) => colorBtn(c)).join('')}</div><div class="row">${btn('oops', '🤔 None of these', 'wee')}${backBtn()}</div>`;
  } else if (ph === 'oops') {
    h = `<h2>No problem! That happens to everybody.</h2><p>Let's look at your cube again. You keep all the parts that are still right.</p>
      <div class="row">${G.stage <= 3 ? btn('restage', `🔍 Check step ${G.stage} again`, 'go') : ''}${btn('where', '🖼️ Pick the picture like mine', G.stage > 3 ? 'go' : '')}</div>
      ${G.stage === 6 ? '<p class="hold">Is just <b>one corner</b> twisted the wrong way? Then somebody twisted it by hand. Ask a grown-up to twist that corner back.</p>' : ''}<div class="row">${backBtn()}</div>`;
  } else if (ph === 'odd') {
    h = `<h2>Hmm, look one more time</h2><p>Count the ${chip('D')} squares on the 4 <b>edges</b> of the top. It should be 0, 2 or 4.</p>
      <p>If it's really 1 or 3, a piece of your cube popped out once and went back in the wrong way. Ask a grown-up to pop out one edge piece and flip it around.</p>
      <div class="row">${btn('back', '🔍 Look again', 'go')}</div>`;
  } else if (ph === 'win') {
    scene.col = E.SOLVED; scene.party = true;
    h = `<h2>🎉 You solved the whole cube!</h2><p>You did ${G.turns} turns all by yourself. Amazing!${settings.wins > 1 ? ` That's <b>${settings.wins} cubes</b> solved!` : ''}</p>
      <div class="row">${btn('again', '🔁 Mix it up and go again', 'go')}</div><div class="row"><a class="ic" href="../">🏠 All games</a></div>`;
    if (!P) write(KEY, null);
  }
  $('panel').innerHTML = h; $('panel').scrollTop = 0;
  drawPics(); say(); practiceTip();
  if (ph === 'win' && !P) confetti();
}
const colorBtn = (c) => `<button data-color="${c}" style="background:${PAINT[name(c)]};color:${DARK.has(name(c)) ? '#fff' : '#2b2140'}">${name(c)}</button>`;
const look3 = () => ({ paint: paints(), names: letters(), ink: inks() });
function drawPics() {
  for (const c of document.querySelectorAll('[data-pic]')) new CubeView(c, { zoom: 1.12 }).draw({ col: E.known(+c.dataset.pic, 'F').map((x) => x), ...look3() });
  for (const c of document.querySelectorAll('[data-top]')) new CubeView(c, { yaw: 0, pitch: 1.05, zoom: 1.12 }).draw({ col: E.shapeCols(E.known(4), c.dataset.top).map((x, i) => (E.PLACES[i].p[1] === 1 && E.PLACES[i].f === 'U' ? x : null)), ...look3() });
}
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
function frame(now) {
  requestAnimationFrame(frame);
  if (!$('start').hidden) { logo.view.yaw = still ? -0.6 : now / 2200; logo.draw({ col: LOGO, paint: Object.fromEntries(E.FACES.map((f) => [f, PAINT[USUAL[f]]])) }); return; }
  if (!scene) return;
  const goal = scene.view || VIEWS[look];
  if (scene.party && !still) main.view.yaw += 0.014;
  else if (!dragged) { for (const k of ['yaw', 'pitch']) main.view[k] += (goal[k] - main.view[k]) * 0.16; }
  let turn = null;
  if (scene.move) {
    // show it over and over: wait, turn, hold, start again
    const len = E.parse(scene.move).times * 900, loop = 700 + len + 900, t = (now - stepAt) % loop;
    turn = { m: scene.move, t: t < 700 ? 0 : t < 700 + len ? ease((t - 700) / len) : 1 };
  }
  main.draw({ ...scene, ...look3(), turn, arrow: scene.move || null, time: now });
  if (P) {
    let mt = null; if (P.anim) { const t = (now - P.anim.at) / 500; if (t >= 1) P.anim = null; else mt = { m: P.anim.m, t: ease(t) }; }
    mini.draw({ col: mt ? P.anim.col : P.real, turn: mt, ...look3() });
    const b = G.phase === 'find' && main.boxOf(P.spot); if (b) Object.assign($('spot').style, { left: `${b[0] + $('cv').offsetLeft}px`, top: `${b[1]}px`, width: `${b[2] - b[0]}px`, height: `${b[3] - b[1]}px` });
  }
}
const LOGO = E.turnAll(E.SOLVED, E.seq("R U F' L D2 B' R2 U' F"));

// ---- tapping and turning the picture ----
let down = null;
$('cv').addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, vx: main.view.yaw, vy: main.view.pitch, moved: false }; try { $('cv').setPointerCapture(e.pointerId); } catch (x) { /* */ } });
$('cv').addEventListener('pointermove', (e) => {
  if (!down || !G || !['find', 'check', 'confirm', 'win'].includes(G.phase)) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) < 12) return;
  down.moved = true; if (!dragged) { dragged = true; renderLook(); }
  main.view.yaw = down.vx + dx * 0.011; main.view.pitch = Math.max(-1.2, Math.min(1.2, down.vy + dy * 0.011));
});
$('cv').addEventListener('pointercancel', () => { down = null; });
$('cv').addEventListener('pointerup', (e) => {
  const d = down; down = null; if (!d || d.moved || !scene?.tap) return;
  const r = $('cv').getBoundingClientRect(), i = main.hit(e.clientX - r.left, e.clientY - r.top, scene.tap);
  if (i == null) return;
  if (P && i !== P.spot) { P.miss = true; practiceTip(); return; }
  step(() => { const c = E.askColor(G.cs); G.place = i; G.col = E.placePiece(G.col, G.cs, c, i); G.phase = 'confirm'; });
});

const ACT = {
  back: () => back(),
  setupOk: () => step(() => { G.phase = 'where'; }),
  mids: () => step(() => { G.phase = 'mids'; G.mid = 0; G.scheme = { ...USUAL }; }),
  where: () => step(() => { G.phase = 'where'; }),
  intro: () => step(() => { G.phase = 'intro'; }),
  plan: () => step(plan),
  already: () => step(() => { const c = E.askColor(G.cs); G.place = E.homeOf(G.col, G.cs, c); G.col = E.placePiece(G.col, G.cs, c, G.place); G.phase = 'confirm'; }),
  yes: () => step(() => { const m = E.solvePiece(G.col, G.stage, G.cs); if (E.isHome(G.col, G.cs) || !m?.length) plan(); else doMoves(m, 'check'); }),
  did: () => {
    if (performance.now() - stepAt < 450) return;   // a double tap must not skip a turn
    step(() => {
      const m = G.q[G.qi]; if (P) { P.anim = { m, col: P.real, at: performance.now() }; P.real = E.turn(P.real, m); }
      G.col = E.turn(G.col, m); G.qi++; G.turns++;
      if (G.qi >= G.q.length) { if (G.then === 'plan') plan(); else G.phase = 'check'; }
    });
  },
  checkOk: () => step(afterCheck),
  oops: () => step(() => { G.phase = 'oops'; }),
  odd: () => step(() => { G.phase = 'odd'; }),
  // forget this step's pieces (the "It's already home" button makes finding the good ones quick)
  restage: () => step(() => { G.col = E.known(G.stage, 'F'); G.phase = 'hold'; }),
  again: () => { newCube(G.scheme); },
};
$('panel').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.act) ACT[d.act]();
  else if (d.stage) step(() => { G.stage = +d.stage; G.col = E.known(G.stage, 'F'); G.phase = G.stage === 1 ? 'intro' : 'hold'; if (G.stage === 1) G.col = E.known(1); });
  else if (d.mid) step(() => { G.scheme[E.FACES[G.mid]] = d.mid; if (++G.mid >= 6) G.phase = 'where'; });
  else if (d.shape) step(() => { if (d.shape === 'plus') { G.col = E.known(5, E.middle(G.col, 'F')); begin(5); } else { G.shape = d.shape; if (d.shape === 'dot') { G.col = E.shapeCols(G.col, 'dot'); doMoves(E.SHAPES.dot.moves, 'check'); } else G.phase = 'spinShape'; } });
  else if (d.color) step(() => {
    if (G.phase === 'spinShape') { G.col = E.shapeCols(E.turnAll(G.col, E.spinTo(G.col, d.color)), G.shape); doMoves(E.SHAPES[G.shape].moves, 'check'); } else { G.col = G.col.slice(); G.col[G.place] = d.color; plan(); }
  });
});

// ---- 🔊 read to me ----
function say() {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel(); if (!settings.talk || P || !$('start').hidden) return;
    const d = document.createElement('div'); d.innerHTML = [...$('panel').querySelectorAll('h2,p')].map((x) => x.innerHTML + '. ').join('');
    const u = new SpeechSynthesisUtterance(d.textContent.replace(/[\u{1F300}-\u{1FAFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '').replace(/([.?!])\s*\./g, '$1')); u.rate = 0.92; speechSynthesis.speak(u);
  } catch (e) { /* no voice */ }
}
function drawTop() { $('talk').textContent = settings.talk ? '🔊' : '🔈'; $('talk').classList.toggle('on', settings.talk); $('talk').setAttribute('aria-pressed', settings.talk); $('abc').classList.toggle('on', settings.abc); $('abc').setAttribute('aria-pressed', settings.abc); }
$('talk').onclick = () => { settings.talk = !settings.talk; saveSettings(); drawTop(); say(); };
$('abc').onclick = () => { settings.abc = !settings.abc; saveSettings(); drawTop(); if (G && $('start').hidden) { const keep = stepAt; const s = settings.talk; settings.talk = false; render(); settings.talk = s; stepAt = keep; } };

// ---- keep the screen on while their hands are full ----
let wake = null;
async function stayOn() { try { if (!wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { /* not supported */ } }
document.addEventListener('visibilitychange', () => { if (G && $('start').hidden) stayOn(); if (document.hidden) { try { speechSynthesis.cancel(); } catch (e) { /* */ } } });

// ---- start screen ----
function openStart() {
  try { speechSynthesis.cancel(); } catch (e) { /* */ }
  const s = read(KEY); scene = null;
  $('start').hidden = false; $('steps').innerHTML = ''; $('title').textContent = '🧩 Cube Coach'; $('look').innerHTML = ''; $('mine').hidden = true; document.body.classList.remove('prac');
  $('startBtns').innerHTML = s?.g ? `<button class="big" id="keep">▶️ Keep going</button><button class="soft" id="fresh">🆕 Start a new cube</button>` : '<button class="big" id="fresh">▶️ Solve my cube</button>';
  if ($('keep')) $('keep').onclick = () => { G = unpack(s.g); hist = s.hist || []; stayOn(); render(); };
  $('fresh').onclick = () => { if (s?.g) sure(() => newCube()); else newCube(); };
}
function sure(yes) {
  const d = $('ask'); d.innerHTML = '<h2>Start over?</h2><p>The coach will forget the cube you were working on.</p><button data-a="n">▶️ Keep my cube</button><button data-a="y">🆕 Start over</button>';
  d.onclick = (e) => { const a = e.target.dataset?.a; if (!a) return; d.close(); if (a === 'y') yes(); }; d.showModal();
}
function newCube(scheme) { P = null; hist = []; G = fresh(scheme); stayOn(); save(); render(); window.jgUsage?.start(); }
$('menu').onclick = () => { if (P) { coach.exit(); return; } openStart(); };   // the cube is always saved
$('how').onclick = () => {
  const d = $('ask'); d.innerHTML = `<h2>❓ How to play</h2><ol><li>Hold your <b>real cube</b> next to this screen.</li><li>The coach asks where <b>one piece</b> is. Tap that spot.</li><li>Copy each <b>turn</b> on your cube, then tap ✅.</li><li>Do that until your cube is solved!</li></ol><p>🔈 reads to you. 🔤 puts letters on the colors. Lost? Tap 🙈 any time.</p><button data-a="n">👍 Got it</button>`;
  d.onclick = (e) => { if (e.target.dataset?.a) d.close(); }; d.showModal();
};
function confetti() {
  for (let i = 0; i < 70; i++) { const c = document.createElement('i'); c.className = 'conf'; c.style.cssText = `left:${Math.random() * 100}vw;background:${Object.values(PAINT)[i % 6]};animation-delay:${Math.random() * 1.4}s`; document.body.append(c); setTimeout(() => c.remove(), 5200); }
}

// ---- 🎓 Learn to play: one piece on a pretend cube ----
function startPractice() {
  coach ||= new window.JGCoach({ name: '🧩 Cube Coach', avoid: '#panel, #mine, #cv', onExit: endPractice });
  G = fresh(); hist = []; G.phase = 'setup';
  P = { real: E.turnAll(E.SOLVED, ['F', 'R']), seen: 0 };
  G.phase = 'find'; G.cs = ['U', 'F'];
  P.spot = P.real.findIndex((c, i) => c === 'U' && E.MATES[i].length === 1 && P.real[E.MATES[i][0]] === 'F');
  render();
}
function practiceTip() {
  if (!P) return;
  const t = (o) => coach.show({ ...o, where: innerWidth < 900 ? 'bottom' : undefined });
  if (P.seen === 0) t({ step: '1/5', title: 'This is a pretend cube', body: '<p>When you play for real, you hold <b>your own cube</b>. For practice, use this one.</p>', point: '#mine', next: () => { P.seen = 1; practiceTip(); } });
  else if (G.phase === 'find') t({ step: '2/5', key: P.miss ? 'miss' : 'find', title: P.miss ? 'Not that one' : 'Find the piece', body: `<p>On the pretend cube, the <b>white and green</b> piece is on the right side, near the top. Tap its <b>white</b> square on the big picture.</p>`, point: '#spot' });
  else if (G.phase === 'confirm') t({ step: '3/5', title: 'Check it', body: '<p>The big picture and the pretend cube have the <b>same piece</b> in the same place. Tap 👍.</p>', point: '[data-act="yes"]' });
  else if (G.phase === 'do') t({ step: '4/5', key: 'do' + G.qi, title: 'Copy the turn', body: '<p>Watch the <b>pink arrow</b>. With a real cube you turn yours the same way. Then tap ✅.</p>', point: '[data-act="did"]' });
  else coach.done({ title: '🎉 You brought a piece home!', body: '<p>White is on top and green matches the front. A whole cube is just that, again and again!</p>', buttons: [['▶️ Play for real', () => { endPractice(); newCube(); }], ['🔁 Practice again', () => { coach.close(); startPractice(); }]] });
}
function endPractice() { P = null; G = null; coach.close(); openStart(); }
$('learn').onclick = () => startPractice();

drawTop(); openStart(); requestAnimationFrame(frame);
