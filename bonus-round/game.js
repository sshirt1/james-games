// 🎁 Bonus Round: the screens. The rules and the save are in engine.js, the puzzles in puzzles.js, the board and keyboard in board.js.
import * as E from './engine.js';
import { $, esc, box, toast, note, confetti } from '../pinochle/js/kidkit.js';
import { tilesHTML, pickKeysHTML, typeKeysHTML, rackHTML, pickText, fitTiles, PRACTICE, LESSON_PICK, LESSON_TYPE } from './board.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { placeHTML } from '../pinochle/js/place.js';
import { firstTime, timeTag, timeSay, groupTag, timesCard } from '../pinochle/js/leveltimes.js';
import { accounts } from '../pinochle/js/cloudlogin.js';
const save = smallSave({ game: 'bonus_round', key: 'bonusRound.v1', empty: E.empty, merge: E.merge, changed: () => { if (!G && !$('dlg').open) menu(true); } });
// G: the puzzle on the screen. phase: 'pick' (choosing letters), 'show' (they turn over), 'solve' (the clock runs), 'over'
// lookLeft: pick time left on a puzzle someone left while picking, so leaving and coming back isn't a way to look at it for longer
const lookLeft = {};
let G = null, P = null, coach = null, duel = null; const D = () => save.data;
const ping = (f, d, w) => { if (!D().set.mute) note(f, d, w); };
const row = (s) => '⭐'.repeat(s) + '☆'.repeat(3 - s), secs = (t) => `${(t / 10).toFixed(1)} seconds`;
const total = () => Object.values(D().done).reduce((a, d) => a + d.s, 0), many = () => Object.keys(D().done).length;
const first = () => Object.values(D().done).filter((d) => d.s === 3).length;   // solved on the first try: the number that matters most
const time1 = (n) => firstTime('bonus_round', D().done[n]);   // the time of a level solved on the first try, or a miss
const sign = (tag, text) => `<${tag} class="logo" aria-label="${text}">${text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="t ${'RSTLNE'.includes(c.toUpperCase()) ? 'open' : 'pick'}">${c.toUpperCase()}</span>`).join('')}</span>`).join('')}</${tag}>`;

// ---- start screen ----
function menu(stay) {
  const y = stay ? $('start').scrollTop : 0, was = stay && [...document.querySelectorAll('#start details')].map((d) => d.open);
  if (G?.phase === 'pick' && !P && !G.duel) lookLeft[`${G.n}.${G.k}`] = Math.max(0, G.pickEnd - Date.now());
  G = P = null; document.body.classList.remove('prac');
  const d = D(), can = E.opened(d.done), up = E.nextUp(d.done), here = E.groupOf(up || 1);
  $('start').hidden = false;
  $('start').innerHTML = `<div class="card">${sign('h2', 'Bonus Round')}
    <p>Pick a category, pick your letters, then beat the clock!</p>${many() ? `<p class="first"><b>🎯 ${first()}</b> solved on the first try</p><p>${many()} of ${E.COUNT} levels solved · ⭐ ${total()}</p>` : ''}${placeHTML('bonus_round', first(), 'first')}
    <button class="wide go" data-n="${up || 1}">${up ? `▶️ Play level ${up}` : '👑 All solved! Play again'}</button>
    <button class="wide" data-do="how" data-played="${many()}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your stars are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your stars</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🏁 Play live with friends</h3><p>2 to 8 players, each on their own device. Same puzzle, your own letters. Solve it first to win!</p><a class="wide go" href="../bonus-round-race/">🏁 Start a room</a><p style="margin:10px 0 0"><a href="../#join" style="color:inherit;font-weight:700">🔑 Got a room code?</a></p></div>
    <div class="card" data-duel>${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>
    ${timesCard('bonus_round', Object.keys(d.done).map(time1))}
    ${E.GROUPS.map(([name, e], k) => { const L = Array.from({ length: E.SIZE }, (_, i) => k * E.SIZE + i + 1).filter((n) => n <= E.COUNT); return `<details class="card" ${(was ? was[k] : k === here) ? 'open' : ''}><summary>${e} ${name}${groupTag('bonus_round', L.map(time1))}<span>${L.filter((n) => d.done[n]).length} of ${L.length}</span></summary>
      <div class="lv">${L.map((n) => { const s = d.done[n]?.s; return `<button data-n="${n}" class="${s ? 'd' : ''} ${n === up ? 'nx' : ''}" ${can.has(n) ? '' : 'disabled'} aria-label="Level ${n}${s ? `, ${s} star${s > 1 ? 's' : ''}${timeSay('bonus_round', time1(n))}` : can.has(n) ? '' : ', locked'}">${n}<small>${s ? '⭐'.repeat(s) : can.has(n) ? '' : '🔒'}</small>${timeTag('bonus_round', time1(n))}</button>`; }).join('')}</div></details>`; }).join('')}
    <div class="card"><h3>⚙️ Settings</h3><h3>⏱️ Time to solve</h3>${clocks()}<button class="sw" data-set="mute" role="switch" aria-checked="${!d.set.mute}">🔊 Sounds<b>${d.set.mute ? 'Off' : '✅ On'}</b></button></div>`;
  $('start').scrollTop = y;
}
const clocks = () => `<div class="clk" role="group" aria-label="Time to solve">${E.CLOCKS.map((s) => `<button data-clock="${s}" aria-pressed="${D().set.clock === s}">${s} sec</button>`).join('')}</div>`;
document.addEventListener('click', (e) => {   // on the start screen and in the category box
  const s = +e.target.closest('[data-clock]')?.dataset.clock; if (!s) return;
  D().set.clock = s; D().st = Date.now(); save.put(); for (const b of document.querySelectorAll('[data-clock]')) b.setAttribute('aria-pressed', +b.dataset.clock === s); ping(660, .1);
});
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.n) choose(+x.n);
  if (x.set) { D().set[x.set] = D().set[x.set] ? 0 : 1; D().st = Date.now(); save.put(); menu(true); ping(660, .12); }
  if (x.do === 'how') how(); if (x.do === 'learn') learn(); if (x.do === 'sign') signIn();
};
const signIn = async () => { if (await save.signIn('Your stars will be there on any device.') && !G) menu(); duel?.start(); };
const how = () => box(`<h2>❓ How to play</h2><ol><li>Pick one of <b>3 categories</b>. A phrase is hidden on the board.</li><li>Every <b>R, S, T, L, N</b> and <b>E</b> shows for free.</li><li>Pick <b>3 more consonants</b> and <b>1 vowel</b>. You have <b>30 seconds</b>, or the rest get picked for you. They turn over too.</li><li>Now the clock starts again! Type the answer. You can type just the missing letters or the whole thing.</li><li>Wrong? Keep trying until time runs out. Tap a space to change its letter.</li><li>Solve the level on your first try for <b>⭐⭐⭐</b>, the second for ⭐⭐, or later for ⭐. Switching to another category counts as another try.</li><li>📬 In a challenge with a friend, the quicker time wins each round, and the match keeps going until one of you ends it. Playing a kid? Give them a <b>⚖️ head start</b> of 15, 30 or 60 seconds when you start the challenge.</li></ol>`, [['👍 Got it', null, 'go']]);

// ---- a level: three puzzles to choose from ----
const catBtn = (p, small) => `${E.CATS[p.cat][1]} <span>${E.CATS[p.cat][0]}${small ? `<br><small>${small}</small>` : ''}</span>`;
function choose(n) {
  const L = E.level(n), s = D().done[n]?.s, t = E.tried(D(), n);
  box(`<h2>Level ${n}</h2><p>Pick a category. Then you have 30 seconds to pick your letters.${s ? ` · you got ${row(s)}` : t ? ` · worth ${'⭐'.repeat(E.stars(t + 1))} now` : ''}</p><p style="margin-bottom:0"><b>⏱️ Time to solve</b></p>${clocks()}`,
    [...L.map((p, k) => [catBtn(p), () => { window.jgUsage?.start(); begin({ p, n, k, clock: D().set.clock }); }, 'cat']), ['☰ Back', () => menu()]]);
}
function begin(o) {
  G = { phase: 'pick', picks: '', g: {}, sel: -1, goAt: 0, endAt: 0, clock: 30, late: false, beep: 6, pickEnd: 0, ...o };
  if (!P) G.pickEnd = G.duel ? G.duel.t0 + E.PICK_MS : Date.now() + (lookLeft[`${G.n}.${G.k}`] ?? E.PICK_MS);
  $('start').hidden = true; $('paper').className = ''; draw(); fit();
}
const left = () => Math.max(0, G.endAt - Date.now());
function draw() {
  const { p, picks, phase } = G, open = phase === 'pick' ? '' : picks;
  $('title').textContent = P ? '🎓 Practice' : G.duel ? `📬 vs ${G.duel.name}` : `Level ${G.n}`;
  $('help').hidden = !!G.duel || phase === 'show' || phase === 'solve' || (phase === 'pick' && !P);   // the clocks don't stop for it
  $('board').innerHTML = tilesHTML(p, { picks: open, g: G.g, sel: phase === 'solve' ? G.sel : -1, all: phase === 'over' && G.tell });
  $('cat').textContent = E.catName(p.cat);
  if (phase === 'pick') { $('msg').textContent = pickText(picks); $('rack').innerHTML = `${rackHTML(picks)}<button class="go" id="go" ${E.allPicked(picks) ? '' : 'disabled'}>Show!</button>`; $('keys').innerHTML = pickKeysHTML(picks); }
  else {
    if (phase !== 'over') $('msg').textContent = phase === 'show' ? 'Here come your letters…' : 'Type the answer!';
    if (!$('bar')) $('rack').innerHTML = '<div class="tock" id="tock"><i id="bar"></i></div><span class="secs" id="secs" role="timer"></span>';
    $('keys').innerHTML = typeKeysHTML(picks); time();
  }
  pickTime(); if (P) tip();
}
function pickTime() { const el = $('pickT'), on = G.phase === 'pick' && !!G.pickEnd, s = Math.max(0, Math.ceil((G.pickEnd - Date.now()) / 1000)); el.hidden = !on; if (on && el.textContent !== `⏱️ ${s}`) el.textContent = `⏱️ ${s}`; el.classList.toggle('low', s <= 5); return s; }
function time() { if (!$('bar')) return; const ms = G.phase === 'show' || P ? G.clock * 1000 : G.phase === 'over' ? G.stopped : left(); $('bar').style.transform = `scaleX(${ms / G.clock / 1000})`; $('secs').textContent = Math.ceil(ms / 1000); $('tock').classList.toggle('low', ms <= 5000); }
const fit = () => { if (G) fitTiles(G.p, $('board'), $('paper'), P && innerHeight < 700 ? 38 : 60); };
new ResizeObserver(fit).observe($('paper')); document.fonts?.ready.then(fit);

// ---- picking letters ----
function pick(l) {
  if (P) { const want = LESSON_PICK[G.picks.length]?.[0]; if (P.intro != null || !want) return; if (l !== want) { ping(190, .2); toast(`Tap ${want} this time`); return; } }
  if (G.picks.includes(l)) G.picks = G.picks.replace(l, '');
  else if (E.canPick(G.picks, l)) G.picks += l;
  else { ping(190, .15); toast(E.GIVEN.includes(l) ? `${l} is showing already!` : E.isVowel(l) ? 'You have your vowel. Tap it to change it.' : 'You have 3 consonants. Tap one to change it.'); return; }
  ping(520 + 40 * G.picks.length, .08); keep(); draw();
}
function reveal(at = Date.now()) {
  if (G.phase !== 'pick') return; if (!G.duel) delete lookLeft[`${G.n}.${G.k}`];
  G.picks = E.autoPick(G.picks); G.phase = 'show'; G.goAt = at + E.REVEAL_MS; G.endAt = G.goAt + G.clock * 1000;
  if (!P && !G.duel && !D().done[G.n]) { E.setTries(D(), G.n, G.k, E.tries(D(), G.n, G.k) + 1); save.put(); }
  keep(); $('paper').className = 'show'; [440, 554, 659].forEach((f, k) => ping(f, .15, k * .12)); draw(); fit();
}
function tick() {
  if (!G) return; const t = Date.now();
  if (G.phase === 'pick' && G.pickEnd) {
    const s = pickTime(); if (s < G.beep && s > 0 && s <= 5) { G.beep = s; ping(520, .08); }
    if (t >= G.pickEnd) { if (!E.allPicked(G.picks)) toast('⏰ Time’s up! The rest were picked for you.', 2400); reveal(G.duel ? G.pickEnd : t); }   // a level's clock to solve starts when they're looking; a challenge's is real time
  }
  if (G.phase === 'show' && t >= G.goAt) { G.phase = 'solve'; G.sel = E.nextBlank(G.p, G.picks, G.g, -1); G.beep = 6; $('paper').className = ''; draw(); ping(880, .25); }
  if (G.phase === 'solve' && !P) { time(); const s = Math.ceil(left() / 1000); if (s < G.beep && s > 0 && s <= 5) { G.beep = s; ping(520, .08); } if (!left()) lose(); }
}
setInterval(tick, 100);

// ---- typing the answer ----
function type(l) {
  if (G.phase !== 'solve') return; const { p, picks, g } = G;
  if (E.shown(picks).has(l)) return;   // shows everywhere already, so it can't be in a hidden space: this is someone typing the whole answer
  if (P) { const want = LESSON_TYPE[Object.keys(g).length]?.[0]; if (l !== want) { ping(190, .2); toast(`Type ${want}`); return; } }
  const was = E.full(p, picks, g); g[G.sel] = l; ping(620, .06);
  if (E.solved(p, picks, g)) { win(); return; }
  G.sel = E.nextBlank(p, picks, g, G.sel);
  if (!was && E.full(p, picks, g)) { G.sel = E.blanks(p, picks)[0]; ping(190, .25); $('paper').className = ''; void $('paper').offsetWidth; $('paper').className = 'no'; toast('Not quite! Type over it to fix it.'); }
  draw();
}
function erase() {
  if (G.phase !== 'solve' || P) return; const b = E.blanks(G.p, G.picks);
  if (!G.g[G.sel]) G.sel = b[Math.max(0, b.indexOf(G.sel) - 1)]; delete G.g[G.sel]; draw();
}
const press = (l) => { if (G.phase === 'pick') pick(l); else type(l); };
$('keys').onclick = (e) => { const l = e.target.closest('button')?.dataset.l; if (l && G) { if (l === 'del') erase(); else press(l); } };
$('rack').onclick = (e) => { if (e.target.closest('#go') && G && (!P || P.intro == null)) reveal(); };
$('board').onclick = (e) => { const t = e.target.closest('.t'); if (!t || G?.phase !== 'solve' || P || t.disabled) return; G.sel = +t.dataset.i; draw(); };
addEventListener('keydown', (e) => {
  if (!G || $('dlg').open || document.getElementById('cloudLogin') || e.altKey || e.ctrlKey || e.metaKey) return; const k = e.key;
  if (/^[a-z]$/i.test(k)) press(k.toUpperCase());
  else if (k === 'Backspace') { e.preventDefault(); if (G.phase === 'pick' && !P) { G.picks = G.picks.slice(0, -1); keep(); draw(); } else erase(); }
  else if (k === 'Enter' && G.phase === 'pick' && E.allPicked(G.picks)) { e.preventDefault(); reveal(); }
  else if (/^Arrow(Left|Right)$/.test(k) && G.phase === 'solve' && !P) { e.preventDefault(); const b = E.blanks(G.p, G.picks), i = b.indexOf(G.sel); G.sel = b[(i + (k === 'ArrowLeft' ? b.length - 1 : 1)) % b.length]; draw(); }
});
$('menu').onclick = () => { if (P) { coach.exit(); return; } if (G?.duel) { if (G.phase !== 'over') duelMenu(); return; } menu(); }; $('help').onclick = how;

// ---- how it ends ----
function win() {
  const me = G, ms = Math.max(100, Date.now() - G.goAt), t = Math.max(1, Math.round(ms / 100)); G.stopped = left(); G.phase = 'over'; G.sel = -1; draw(); $('paper').className = 'won';
  $('msg').textContent = '🎉 You solved it!'; [523, 659, 784, 1047].forEach((f, k) => ping(f, .3, k * .11)); if (P) return; confetti(40);
  if (G.duel) { setTimeout(() => { if (G === me) duel.finish(ms); }, 1600); return; }
  const was = D().done[G.n], s = was?.s || E.stars(E.tried(D(), G.n));   // the first solve decides
  D().done[G.n] = { s, t: Math.min(t, was?.t || 999), f: Math.min(999, was ? was.f || was.t : t), u: Date.now() }; delete D().tr[G.n]; save.put();
  setTimeout(() => {
    if (G !== me) return; const up = E.nextUp(D().done), btns = [up ? [`▶️ Level ${up}`, () => choose(up), 'go'] : ['👑 You solved them all!', () => menu(), 'go']];
    if (!save.user()) btns.push(['🔑 Sign in to keep your stars', signIn]); btns.push(['☰ All levels', () => menu()]);
    box(`<div class="big" role="img" aria-label="${s} star${s > 1 ? 's' : ''}">${row(s)}</div><p><b>${was ? 'Solved again! Your stars stay the same.' : ['Solved after a few tries', 'Solved on the second try', '🎯 Solved on the first try!'][s - 1]}</b></p><p class="q">${esc(G.p.text)}</p><p>Solved in <b>${secs(t)}</b>${was && s === 3 ? ` · first time ${secs(D().done[me.n].f)}` : ''}</p>${placeHTML('bonus_round', first(), 'first')}`, btns);
  }, 1500);
}
function lose() {
  const me = G; G.stopped = 0; G.phase = 'over'; G.sel = -1; $('msg').textContent = '⏰ Time’s up!'; draw(); [392, 330, 262].forEach((f, k) => ping(f, .3, k * .18));
  if (G.duel) { toast(`Time’s up! You’ll see the answer once ${G.duel.name} has played.`, 3200); setTimeout(() => { if (G === me) duel.finish(-1); }, 1800); return; }
  setTimeout(() => { if (G === me) again(); }, 900);
}
function again() {
  const me = G, retry = { p: me.p, n: me.n, k: me.k, clock: D().set.clock }, open = !D().done[me.n], t = E.tried(D(), me.n);
  box(`<h2>⏰ Time’s up!</h2><p>So close! Try it again with other letters${open ? ` for ${'⭐'.repeat(E.stars(t + 1))}` : ''}, or pick another category.</p>`, [
    ['🔁 Try it again', () => begin(retry), 'go'], ['🗂️ Pick another category', () => choose(me.n)],
    [`👀 Show me the answer${open && t === 1 ? ' (costs a ⭐)' : ''}`, () => { if (open && t === 1) { E.setTries(D(), me.n, me.k, 2); save.put(); } me.tell = true; draw(); ping(660, .2); setTimeout(() => { if (G === me) box(`<p class="q"><small>${esc(E.catName(me.p.cat))}</small>${esc(me.p.text)}</p>`, [['🗂️ Pick a category', () => choose(me.n), 'go'], ['☰ All levels', () => menu()]]); }, 1200); }],
    ['☰ All levels', () => menu()]]);
}

// ---- 🎓 Learn to play: one puzzle, no clock ----
const INTRO = [
  ['Guess the phrase!', '<p>Under the board is the <b>category</b>: this one is a food. Your job is to work out the whole thing.</p>', '#cat'],
  ['Free letters', '<p>Every <b>R, S, T, L, N</b> and <b>E</b> shows for free. A light blue space is a hidden letter.</p>', '#board'],
];
function learn() {
  coach ||= new window.JGCoach({ name: '🎁 Bonus Round', avoid: '#board, #cat, #keys, #rack', onExit: () => menu() });
  P = { intro: 0 }; document.body.classList.add('prac'); begin({ p: E.puzzle(PRACTICE), n: 0, k: 0, clock: 30 });
}
function tip() {
  const at = { where: 'top' }, of = INTRO.length + LESSON_PICK.length + LESSON_TYPE.length + 1;
  if (P.intro != null) { const i = P.intro, [title, body, point] = INTRO[i]; coach.show({ ...at, key: `i${i}`, step: `${i + 1}/${of}`, title, body, point, next: () => { P.intro = i + 1 < INTRO.length ? i + 1 : null; draw(); } }); return; }
  if (G.phase === 'pick') {
    const i = G.picks.length, l = LESSON_PICK[i];
    coach.show(l ? { ...at, key: `p${i}`, step: `${i + 3}/${of}`, title: l[1], body: l[2], point: `#keys [data-l="${l[0]}"]` } : { ...at, key: 'go', step: `7/${of}`, title: 'Show them!', body: '<p>Tap <b>Show!</b> to turn over your letters. In a real game you have 30 seconds to pick, and the clock to solve starts right after.</p>', point: '#go' }); return;
  }
  if (G.phase === 'solve') { const i = Object.keys(G.g).length, l = LESSON_TYPE[i]; coach.show({ ...at, key: `t${i}`, step: `${i + 8}/${of}`, title: l[1], body: l[2], point: `#keys [data-l="${l[0]}"]` }); return; }
  if (G.phase === 'over') coach.done({ title: '🎉 BIRTHDAY CAKE!', body: '<p>That’s it! In a real game you have 30 seconds to pick your letters, then 20, 30 or 45 seconds to type the answer. Pick how long when you pick a category.</p>', buttons: [['▶️ Play for real', () => { coach.close(); menu(); choose(E.nextUp(D().done) || 1); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] });
}
menu();

// ---- 📬 Challenge a friend: the same puzzle for both, one after the other (../pinochle/js/duel.js) ----
// The clock is real time from the moment you tap Start: 30 seconds at most to pick letters, then the time to solve.
const DKEY = 'bonusRound.v1.duel';   // my letters, in case the page closes
function keep() { if (G.duel) try { localStorage.setItem(DKEY, JSON.stringify({ at: G.duel.t0, picks: G.picks, goAt: G.goAt })); } catch (e) { /* private mode */ } }
const duelMenu = () => box('<h2>⏱️ The clock keeps going!</h2><p>You can come back to this puzzle, but the time doesn’t stop.</p>', [['▶️ Keep playing', null, 'go'], ['☰ Leave it for now', () => { keep(); duel.close(); }], ['🏳️ Give up this round', () => { if (G?.duel) { G.phase = 'over'; duel.finish(-1); } }]]);
(async () => {
  const link = new URLSearchParams(location.search).get('g');
  if (!await accounts()) { const c = document.querySelector('[data-duel]'); if (c) c.innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const { Duel } = await import('../pinochle/js/duel.js');
  duel = new Duel({ game: 'bonus-round', label: '🎁 Bonus Round', failed: '❌ didn’t solve it',
    options: [['diff', 'How hard?', { easy: '🐣 Easy', medium: '🙂 Medium', hard: '🔥 Hard', mix: '🎲 Mix' }, 'easy'], ['clock', 'Time to solve', Object.fromEntries(E.CLOCKS.map((s) => [s, `${s} sec`])), '30']],
    seen: () => D().race, signIn: (why) => save.signIn(why),
    // Whoever starts the round picks its category for both. The same three come back if they leave and return.
    puzzle: (o, seen, n, id) => new Promise((done) => {
      const R = E.rng(id), diff = o.diff === 'mix' ? E.DIFFS[Math.floor(R() * 3)] : o.diff, L = E.choices(diff, seen, [], R);
      box('<h2>Pick a category</h2><p>You both get this puzzle. The clock starts right after you pick: 30 seconds to choose your letters, then you solve!</p>', [...L.map((q) => [catBtn(E.more(q)), () => done({ q, s: +o.clock || 30 }), 'cat']), ['↩️ Not yet', () => done(null)]]);
    }),
    play: (z, d) => {
      let was = null; try { was = JSON.parse(localStorage.getItem(DKEY)); } catch (e) { /* */ } if (was?.at !== d.t0) was = null;
      P = null; document.body.classList.remove('prac'); D().race = E.addSeen(D().race, z.q); save.put();
      begin({ p: E.more(z.q), n: 0, k: 0, clock: z.s, duel: d, picks: E.cleanPicks(was?.picks) }); if (was?.goAt) reveal(was.goAt - E.REVEAL_MS); tick();
    },
    stop: () => menu(),
    about: (z) => { const p = E.more(z.q); return `<p class="q"><small>${esc(E.catName(p.cat))}</small>${esc(p.text)}</p>`; } });
  if (link) duel.open(link); else duel.start();
  if (!link && window.jgUsage?.last() === 'duel') window.jgUsage.scrollToLast(() => (G ? null : document.querySelector('[data-duel]')));   // a challenge was the last thing played
})().catch((e) => console.warn('duel', e));
