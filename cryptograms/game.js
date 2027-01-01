// 🔐 Cryptograms: the screens. The rules and the save are in engine.js, the quotes in levels.js.
import * as E from './engine.js';
import { $, esc, box, toast, note, confetti } from '../pinochle/js/kidkit.js';
import { tilesHTML, keysHTML, fitTiles, moreBelow, countText, codeMark, LESSON, PRACTICE } from './board.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { placeHTML } from '../pinochle/js/place.js';
import { firstTime, timeTag, timeSay, groupTag, timesCard } from '../pinochle/js/leveltimes.js';
import { accounts } from '../pinochle/js/cloudlogin.js';
const save = smallSave({ game: 'cryptograms', key: 'cryptograms.v1', empty: E.empty, merge: E.merge, changed: () => { if (!G) menu(true); } });
const CUR = 'cryptograms.v1.cur';   // only says that a board is in the middle, so ✖ in the home page's Keep playing row can't delete any stars
let G = null, P = null, coach = null, duel = null; const D = () => save.data;
const cur = (n) => { try { if (n) localStorage.setItem(CUR, JSON.stringify({ n })); else localStorage.removeItem(CUR); } catch (e) { /* private mode */ } };
const ping = (f, d, w) => { if (!D().set.mute) note(f, d, w); };
const mark = (c) => codeMark(c, D().set.nums), row = (s) => '⭐'.repeat(s) + '☆'.repeat(3 - s);
const clock = (t) => (t >= 3600 ? `${Math.floor(t / 3600)} hr ${Math.floor(t / 60) % 60} min` : t >= 60 ? `${Math.floor(t / 60)} min ${t % 60} sec` : `${t} sec`);
const first = (n) => firstTime('cryptograms', D().done[n]);
const total = () => Object.values(D().done).reduce((a, d) => a + d.s, 0), many = () => Object.keys(D().done).length;

// ---- start screen ----
const inMiddle = () => Object.entries(D().part).filter(([, p]) => Object.keys(p.g).length || p.k.length).sort((a, b) => b[1].u - a[1].u)[0]?.[0];
function menu(stay) {
  const y = stay ? $('start').scrollTop : 0, was = stay && [...document.querySelectorAll('#start details')].map((d) => d.open);
  G = P = null; document.body.classList.remove('prac');
  const d = D(), mid = +inMiddle() || 0, can = E.opened(d.done).add(mid), up = mid || E.nextUp(d.done), key = E.cipher(5), here = E.groupOf(up || 1);
  $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><h2 class="logo" aria-label="Cryptograms">${[...'CRYPTOGRAMS'].map((c) => `<span aria-hidden="true"><b>${c}</b><i>${key[c]}</i></span>`).join('')}</h2>
    <p>Crack the secret code to read a famous quote!</p>${many() ? `<p><b>${many()} of ${E.COUNT}</b> solved · ⭐ <b>${total()}</b></p>` : ''}${placeHTML('cryptograms', many())}
    <button class="wide go" data-n="${up || 1}">${mid ? `▶️ Keep going: level ${mid}` : up ? `▶️ Play level ${up}` : '👑 All solved! Play again'}</button>
    <button class="wide" data-do="how" data-played="${many()}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your stars are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your stars</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🏁 Race friends</h3><p>2 to 8 players, each on their own device. Everyone gets the same secret quote. Crack it first to win!</p><a class="wide go" href="../cryptograms-race/">🏁 Start a race</a><p style="margin:10px 0 0"><a href="../#join" style="color:inherit;font-weight:700">🔑 Got a room code?</a></p></div>
    <div class="card" data-duel>${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>
    ${timesCard('cryptograms', Object.keys(d.done).map(first))}
    ${E.GROUPS.map(([name, e], k) => { const L = Array.from({ length: E.SIZE }, (_, i) => k * E.SIZE + i + 1).filter((n) => n <= E.COUNT); return `<details class="card" ${(was ? was[k] : k === here) ? 'open' : ''}><summary>${e} ${name}${groupTag('cryptograms', L.map(first))}<span>${L.filter((n) => d.done[n]).length} of ${L.length}</span></summary>
      <div class="lv">${L.map((n) => { const s = d.done[n]?.s, m = !!d.part[n]; return `<button data-n="${n}" class="${s ? 'd' : ''} ${m ? 'mid' : ''} ${n === up ? 'nx' : ''}" ${can.has(n) ? '' : 'disabled'} aria-label="Level ${n}${s ? `, ${s} star${s > 1 ? 's' : ''}${timeSay('cryptograms', first(n))}` : can.has(n) ? '' : ', locked'}">${n}<small>${s ? '⭐'.repeat(s) : m ? '✏️' : can.has(n) ? '' : '🔒'}</small>${timeTag('cryptograms', first(n))}</button>`; }).join('')}</div></details>`; }).join('')}
    <div class="card"><h3>⚙️ Settings</h3><button class="sw" data-set="nums" role="switch" aria-checked="${!!d.set.nums}">🔢 Numbers for the code<b>${d.set.nums ? '✅ On' : 'Off'}</b></button><button class="sw" data-set="mute" role="switch" aria-checked="${!d.set.mute}">🔊 Sounds<b>${d.set.mute ? 'Off' : '✅ On'}</b></button></div>`;
  $('start').scrollTop = y;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.n) open(+x.n);
  if (x.set) { D().set[x.set] = D().set[x.set] ? 0 : 1; D().st = Date.now(); save.put(); menu(true); ping(660, .12); }
  if (x.do === 'how') how(); if (x.do === 'learn') learn(); if (x.do === 'sign') signIn();
};
const signIn = async () => { if (await save.signIn('Your stars and puzzles will be there on any device.') && !G) menu(); duel?.start(); };
const how = () => box(`<h2>❓ How to play</h2><ol><li>A famous quote is hidden in a code. Every letter was swapped for a different one.</li><li>The swap is the same all the way through. If <b>Q</b> stands for <b>E</b> once, <b>every Q</b> is an E.</li><li>Tap a space, then type the letter you think it is. It fills in everywhere.</li><li>Good places to start: a word with <b>one letter</b> is A or I. The most common letter is often <b>E</b>. <b>THE</b> and <b>AND</b> show up a lot.</li><li>Finish with no help for <b>⭐⭐⭐</b>. A 🔍 Check or a 💡 Hint costs a star, but you always keep at least one.</li><li><b>⏱️ My times</b> counts only your first try at each level. A hint adds 30 seconds and a check adds 15.</li><li>📬 In a challenge with a friend, the quicker time wins each round, and the match keeps going until one of you ends it. Playing a kid? Give them a <b>⚖️ head start</b> of 15, 30 or 60 seconds when you start the challenge.</li></ol>`, [['👍 Got it', null, 'go']]);

// ---- a puzzle ----
function open(n) {
  const p = E.level(n), s = D().part[n], ok = s && Object.keys(s.g).every((c) => p.answer[c]);
  P = null; G = { p, n, g: ok ? { ...s.g } : {}, k: ok ? s.k.filter((c) => p.answer[c]) : [], h: ok ? s.h : 0, t: ok ? s.t : 0, sel: 0, undo: [], bad: [] };
  Object.assign(G.g, p.given); for (const c of G.k) G.g[c] = p.answer[c];
  if (!ok) window.jgUsage?.start(); window.jgUsage?.way('solo'); begin();
}
function begin() { G.sel = Math.max(0, G.p.order.findIndex((c) => !G.g[c])); $('start').hidden = true; $('paper').classList.remove('won'); $('paper').scrollTop = 0; draw(); fit(); }
const fixed = (c) => c in G.p.given || G.k.includes(c), code = () => G.p.order[G.sel];
function keep() {
  if (G.duel) { try { localStorage.setItem(DKEY, JSON.stringify({ at: G.duel.t0, g: G.g, k: G.k, pen: G.pen })); } catch (e) { /* private mode */ } return; }
  if (P || G.over) return; const g = Object.fromEntries(Object.entries(G.g).filter(([c]) => !(c in G.p.given)));
  D().part[G.n] = { g, k: G.k, h: G.h, t: G.t, u: Date.now() }; cur(Object.keys(g).length ? G.n : 0);
  const old = Object.keys(D().part).sort((a, b) => D().part[b].u - D().part[a].u).slice(E.KEEP); for (const k of old) delete D().part[k];
  save.put();
}
function draw() {
  const { p, g } = G, c = code();
  $('title').textContent = P ? '🎓 Practice' : G.duel ? `📬 vs ${G.duel.name}` : `Level ${G.n}`; const st = E.stars(G.h);
  $('stars').textContent = P ? '' : G.duel ? duelTime() : row(st); $('stars').setAttribute('aria-label', P || G.duel ? '' : `Worth ${st} star${st > 1 ? 's' : ''} now`);
  $('board').innerHTML = tilesHTML(p, { g, sel: G.sel, fixed, bad: G.bad, nums: D().set.nums });
  $('by').innerHTML = P ? '' : (G.duel || E.groupOf(G.n) === E.GROUPS.length - 1) && !G.over ? 'Who said it? Solve it to find out!' : `<b>${esc(p.by)}</b>${G.over ? ` · ${esc(p.from)}` : ''}`;   // where it's from can give the quote away
  $('keys').innerHTML = keysHTML(g, c, fixed); $('msg').textContent = countText(p, c, D().set.nums);
  $('undo').disabled = !!P || !G.undo.length || !!G.over; $('clear').disabled = !!P || !!G.over || !Object.keys(g).some((k) => !fixed(k)); $('check').disabled = $('hint').disabled = !!P || !!G.over;
  $('board').querySelector('.on')?.scrollIntoView({ block: 'nearest' }); more(); if (P) tip();
}
function fit() { if (G) { fitTiles(G.p, $('board'), $('paper'), P ? 34 : 54); more(); } }
const more = () => { $('more').hidden = !G || !moreBelow($('paper')); };
$('paper').addEventListener('scroll', more, { passive: true });
$('more').onclick = () => $('paper').scrollBy({ top: $('paper').clientHeight * .7, behavior: 'smooth' });
addEventListener('resize', fit); document.fonts?.ready.then(fit);
const remember = () => { G.undo.push(JSON.stringify(G.g)); if (G.undo.length > 60) G.undo.shift(); };
function forward() { const o = G.p.order, L = o.length; for (let k = 1; k <= L; k++) { const i = (G.sel + k) % L; if (!G.g[o[i]]) { G.sel = i; return; } } }
function type(l) {
  if (!G || G.over) return; const c = code();
  if (P) { if (P.intro) return; if (l !== P.want) { ping(190, .2); toast(`Try ${P.want} this time`); return; } }
  if (fixed(c)) { toast('That letter is already right!'); forward(); draw(); return; }
  const at = Object.keys(G.g).find((x) => G.g[x] === l); if (at === c) { forward(); draw(); return; }
  if (at && fixed(at)) { toast(`${l} is already used`); return; }
  remember(); if (at) { delete G.g[at]; toast(`Moved ${l} from ${mark(at)}`); } G.g[c] = l; G.bad = G.bad.filter((x) => x !== c && x !== at); ping(520 + 12 * E.AZ.indexOf(l), .08); after();
}
function after() {
  if (E.solved(G.p, G.g)) { win(); return; }
  if (E.full(G.p, G.g)) { const n = E.wrong(G.p, G.g).length; toast(`So close! ${n} letters are off.`.replace(/^(.*!) 1 letters are/, '$1 1 letter is'), 2600); ping(190, .2); } else forward();
  keep(); draw();
}
function erase() {
  if (!G || G.over || P) return; const c = code();
  if (G.g[c] && !fixed(c)) { remember(); delete G.g[c]; G.bad = G.bad.filter((x) => x !== c); keep(); } else if (G.sel) G.sel--; draw();
}
function undo() { if (!G || G.over || P || !G.undo.length) return; G.g = JSON.parse(G.undo.pop()); for (const c of G.k) { for (const x in G.g) if (G.g[x] === G.p.answer[c]) delete G.g[x]; G.g[c] = G.p.answer[c]; } G.bad = []; keep(); draw(); }
$('undo').onclick = undo;
$('clear').onclick = () => box('<h2>🧹 Start this one over?</h2><p>Your letters will be cleared. Hints you used stay.</p>', [['🧹 Clear my letters', () => { remember(); for (const c of Object.keys(G.g)) if (!fixed(c)) delete G.g[c]; G.bad = []; G.sel = Math.max(0, G.p.order.findIndex((c) => !G.g[c])); keep(); draw(); }], ['Keep playing', null, 'go']]);
$('check').onclick = () => {
  if (!Object.keys(G.g).some((c) => !fixed(c))) { toast('Fill in some letters first'); return; }
  G.h++; penalty(E.PEN.check); G.bad = E.wrong(G.p, G.g); ping(G.bad.length ? 190 : 880, .2); keep(); draw(); toast(G.bad.length ? `${G.bad.length} wrong letter${G.bad.length > 1 ? 's' : ''}, in red` : 'All right so far!', 2200);
};
$('hint').onclick = () => {
  const need = (c) => G.g[c] !== G.p.answer[c]; let c = code(); if (!need(c)) c = Object.keys(G.p.answer).filter(need).sort((a, b) => G.p.count[b] - G.p.count[a])[0]; if (!c) return;
  const a = G.p.answer[c]; G.h++; penalty(E.PEN.hint); for (const x of Object.keys(G.g)) if (G.g[x] === a) delete G.g[x]; G.g[c] = a; G.k.push(c); G.bad = G.bad.filter((x) => G.g[x] && x !== c); if (code() !== c) G.sel = G.p.order.indexOf(c); ping(880, .2); toast(`${mark(c)} is ${a}`); after();
};
$('keys').onclick = (e) => { const l = e.target.closest('button')?.dataset.l; if (l) { if (l === 'del') erase(); else type(l); } };
$('board').onclick = (e) => { const i = e.target.closest('.t')?.dataset.i; if (i == null || G.over || P) return; G.sel = +i; draw(); };
$('menu').onclick = () => { if (P) { coach.exit(); return; } if (G?.duel) { duelMenu(); return; } if (G && !G.over && worthKeeping()) keep(); menu(); }; $('help').onclick = how;
addEventListener('keydown', (e) => {
  if (!G || $('dlg').open || document.getElementById('cloudLogin') || e.altKey) return; const k = e.key;
  if (e.ctrlKey || e.metaKey) { if (k.toLowerCase() === 'z') { e.preventDefault(); undo(); } return; }
  if (/^[a-z]$/i.test(k)) type(k.toUpperCase()); else if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); erase(); }
  else if (!P && !G.over && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); const L = G.p.order.length; G.sel = (G.sel + (k === 'ArrowLeft' ? L - 1 : 1)) % L; draw(); }
});
setInterval(() => { if (G?.duel && !G.over) $('stars').textContent = duelTime(); if (G && !G.over && !P && !document.hidden && !$('dlg').open) G.t++; }, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden && G && !P && !G.duel && !G.over && worthKeeping()) keep(); });
// A level's first time is all the time spent on it, so an unsolved one is kept even before a letter is typed
function worthKeeping() { return D().part[G.n] || !D().done[G.n] || Object.keys(G.g).some((c) => !fixed(c)); }
function win() {
  if (P) { draw(); return; }
  if (G.duel) {
    const me = G, ms = Date.now() - G.duel.t0 + G.pen * 1000; G.over = true; G.bad = []; draw(); $('stars').textContent = duelClock(ms); $('paper').classList.add('won'); $('msg').textContent = '🎉 You cracked it!'; [523, 659, 784, 1047].forEach((f, k) => ping(f, .3, k * .11)); confetti(30);
    setTimeout(() => { if (G === me) duel.finish(ms); }, 1600); return;
  }
  G.over = true; const s = E.stars(G.h), was = D().done[G.n], first = !was, t = Math.max(1, G.t), help = E.PEN.hint * G.k.length + E.PEN.check * Math.max(0, G.h - G.k.length);
  D().done[G.n] = { s: Math.max(s, was?.s || 0), t: Math.min(t, was?.t || 86400), f: was ? was.f || was.t : t + help, u: Date.now() }; delete D().part[G.n]; cur(0); save.put();
  G.bad = []; draw(); $('paper').classList.add('won'); $('msg').textContent = '🎉 You cracked it!'; [523, 659, 784, 1047].forEach((f, k) => ping(f, .3, k * .11)); confetti(s === 3 ? 60 : 30);
  const me = G, up = E.nextUp(D().done);
  setTimeout(() => {
    if (G !== me) return;
    const btns = [up && many() < E.COUNT ? [`▶️ Level ${up}`, () => open(up), 'go'] : ['👑 You solved them all!', () => menu(), 'go']];
    if (s < 3) btns.push(['🔁 Try again for ⭐⭐⭐', () => open(me.n)]); if (!save.user()) btns.push(['🔑 Sign in to keep your stars', signIn]); btns.push(['☰ All levels', () => menu()]);
    box(`<div class="big" role="img" aria-label="${s} star${s > 1 ? 's' : ''}">${row(s)}</div><p class="q">“${esc(G.p.quote)}”<small><b>${esc(G.p.by)}</b><br>${esc(G.p.from)}</small></p><p>Solved in ${clock(t)}${!first ? ` · first time ${clock(D().done[G.n].f)}` : help ? ` + ${clock(help)} for help = <b>${clock(t + help)}</b>` : ''}</p>${placeHTML('cryptograms', many())}`, btns);
  }, 1500);
}

// ---- 🎓 Learn to play: a tiny code, one letter at a time ----
function learn() {
  coach ||= new window.JGCoach({ name: '🔐 Cryptograms', avoid: '#board, #keys', onExit: () => menu() });
  const p = E.puzzle(...PRACTICE, E.cipher(12)); P = { intro: true, want: 'A' };
  G = { p, n: 0, g: { ...p.given }, k: [], h: 0, t: 0, sel: 0, undo: [], bad: [] }; document.body.classList.add('prac'); begin();
}
function tip() {
  const i = LESSON.findIndex(([a]) => !Object.values(G.g).includes(a)), at = { where: 'top' };
  if (i < 0) { coach.done({ title: '🎉 You cracked the code!', body: '<p>The real puzzles are famous quotes. The first ones have some letters filled in, and they get harder as you go.</p>', buttons: [['▶️ Play for real', () => { coach.close(); document.body.classList.remove('prac'); open(E.nextUp(D().done) || 1); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] }); return; }
  if (P.intro) { coach.show({ ...at, step: '1/6', title: 'A secret code', body: '<p>Every letter was swapped for another one, shown <b>under</b> each line. The same code letter always means the same thing. <b>O</b> and <b>G</b> are filled in for you.</p>', point: '#board', next: () => { P.intro = false; draw(); } }); return; }
  const [a, title, body] = LESSON[i], c = Object.keys(G.p.answer).find((x) => G.p.answer[x] === a); P.want = a;
  if (code() !== c) { G.sel = G.p.order.indexOf(c); draw(); return; }
  coach.show({ ...at, step: `${i + 2}/6`, key: `s${a}`, title, body, point: `[data-l="${a}"]` });
}
menu();

// ---- 📬 Challenge a friend: the same quote for both, one after the other (../pinochle/js/duel.js). The quotes are Cryptogram Race's. ----
const DKEY = 'cryptograms.v1.duel';   // the letters so far, in case the page closes
let duelClock = null;
const duelTime = () => duelClock(Date.now() - G.duel.t0 + G.pen * 1000).replace(/\.\d/, '');
function penalty(s) { if (!G.duel) return; G.pen += s; toast(`+${s} seconds`); }
const duelMenu = () => box('<h2>⏱️ The clock keeps going!</h2><p>You can come back to this puzzle, but the time doesn’t stop.</p>', [['▶️ Keep playing', null, 'go'], ['☰ Leave it for now', () => { keep(); duel.close(); }], ['🏳️ Give up this round', () => { G.over = true; duel.finish(-1); }]]);
(async () => {
  const link = new URLSearchParams(location.search).get('g');
  if (!await accounts()) { const c = document.querySelector('[data-duel]'); if (c) c.innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const [D2, R] = await Promise.all([import('../pinochle/js/duel.js'), import('../cryptograms-race/rules.js')]);
  duelClock = D2.clock;
  duel = new D2.Duel({ game: 'cryptograms', label: '🔐 Cryptograms',
    options: [['diff', 'How hard?', { easy: '🐣 Easy', medium: '🙂 Medium', hard: '🔥 Hard', mix: '🎲 Mix' }, 'easy']],
    seen: () => D().race, signIn: (why) => save.signIn(why),
    puzzle: (o, seen, n) => { const S = { round: 0, cfg: { diff: o.diff, time: 0 }, used: [], players: [], prog: [] }; return R.startRound(S, 0, Math.random, seen).puz; },
    play: (z, d) => {
      const p = R.puzzleOf(z); let was = null; try { was = JSON.parse(localStorage.getItem(DKEY)); } catch (e) { /* */ } if (was?.at !== d.t0) was = null;
      P = null; document.body.classList.remove('prac'); G = { p, n: 0, g: { ...was?.g, ...p.given }, k: (was?.k || []).filter((c) => p.answer[c]), h: 0, t: 0, sel: 0, undo: [], bad: [], pen: +was?.pen || 0, duel: d };
      D().race = E.addSeen(D().race, z.q); save.put(); begin(); $('msg').textContent = '🔍 Check adds 15 seconds, 💡 Hint adds 30';
    },
    stop: () => menu(),
    about: (z) => { const p = R.puzzleOf(z); return `<p class="q">“${esc(p.quote)}”<small><b>${esc(p.by)}</b><br>${esc(p.from)}</small></p>`; } });
  if (link) duel.open(link); else duel.start();
  if (!link && window.jgUsage?.last() === 'duel') window.jgUsage.scrollToLast(() => (G ? null : document.querySelector('[data-duel]')));   // a challenge was the last thing played
})().catch((e) => console.warn('duel', e));
