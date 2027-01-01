// 🧮 Calc Quest: the screens. The rules, the solver and the save are in engine.js, the calculator in pad.js, the levels in levels.js.
import * as E from './engine.js';
import { Board, screenHTML, keysHTML, helpList, why, show } from './pad.js';
import { $, esc, box, toast, note, confetti } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { placeHTML } from '../pinochle/js/place.js';
import { firstTime, timeTag, timeSay, groupTag, timesCard } from '../pinochle/js/leveltimes.js';
import { accounts } from '../pinochle/js/cloudlogin.js';
const save = smallSave({ game: 'calc_quest', key: 'calcQuest.v1', empty: E.empty, merge: E.merge, changed: () => { if (!G) menu(true); } });
let G = null, P = null, coach = null, duel = null, duelClock = null; const D = () => save.data;
const ping = (f, d, w) => { if (!D().set.mute) note(f, d, w); }, tune = () => [523, 659, 784, 1047].forEach((f, k) => ping(f, .3, k * .11));
const clock = (t) => (t >= 60 ? `${Math.floor(t / 60)} min ${t % 60} sec` : `${t} sec`), own = () => Object.values(D().done).filter((d) => d.s === 3).length, many = () => Object.keys(D().done).length;

const first = (n) => firstTime('calc_quest', D().done[n]);
// A level's first time is all the time spent on it, so leaving and coming back doesn't start the clock again
function keepTime() { if (!G || P || G.duel || G.b.won || D().done[G.n]) return; D().sp = [G.n, G.t, G.h]; save.put(); }

// ---- start screen ----
function menu(stay) {
  const y = stay ? $('start').scrollTop : 0, was = stay && [...document.querySelectorAll('#start details')].map((d) => d.open); G = P = null; document.body.classList.remove('prac');
  const d = D(), can = E.opened(d.done), up = E.nextUp(d.done), here = E.groupOf(up || 1);
  $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><div style="font-size:54px;line-height:1.2">🧮</div><h2>Calc Quest</h2>
    <p>This calculator is missing most of its keys! Can you still get to the goal?</p>${many() ? `<p><b>${many()} of ${E.COUNT}</b> solved</p><p>✅ <b>${own()}</b> with no hints${many() > own() ? ` · 💡 <b>${many() - own()}</b> with a hint` : ''}</p>` : ''}${placeHTML('calc_quest', many())}
    <button class="wide go" data-n="${up || 1}">${up ? `▶️ Play level ${up}` : '👑 All solved! Play again'}</button>
    <button class="wide" data-do="how" data-played="${many()}">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your levels are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your levels</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🏁 Race friends</h3><p>2 to 8 players, each on their own device. Everyone gets the same puzzles at the same time!</p><a class="wide go" href="../calc-quest-race/">🏁 Start a race</a><p style="margin:10px 0 0"><a href="../#join" style="color:inherit;font-weight:700">🔑 Got a room code?</a></p></div>
    <div class="card" data-duel>${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>
    ${timesCard('calc_quest', Object.keys(d.done).map(first))}
    ${E.GROUPS.map(([name, e], k) => { const L = Array.from({ length: E.SIZE }, (_, i) => k * E.SIZE + i + 1).filter((n) => n <= E.COUNT); return `<details class="card" ${(was ? was[k] : k === here) ? 'open' : ''}><summary>${e} ${name}${groupTag('calc_quest', L.map(first))}<span>${L.filter((n) => d.done[n]).length} of ${L.length}</span></summary>
      <div class="lv">${L.map((n) => { const s = d.done[n]?.s; return `<button data-n="${n}" class="${s ? 'd' : ''} ${n === up ? 'nx' : ''}" ${can.has(n) ? '' : 'disabled'} aria-label="Level ${n}${s ? `, solved ${s === 3 ? 'with no hints' : 'with a hint'}${timeSay('calc_quest', first(n))}` : can.has(n) ? '' : ', locked'}">${n}<small>${s ? (s === 3 ? '✅' : '💡') : can.has(n) ? '' : '🔒'}</small>${timeTag('calc_quest', first(n))}</button>`; }).join('')}</div></details>`; }).join('')}
    <div class="card"><button class="sw" data-set="mute" role="switch" aria-checked="${!d.set.mute}">🔊 Sounds<b>${d.set.mute ? 'Off' : '✅ On'}</b></button></div>`;
  $('start').scrollTop = y;
}
$('start').onclick = (e) => {
  const x = e.target.closest('button')?.dataset; if (!x) return; if (x.n) open(+x.n); if (x.set) { D().set.mute = D().set.mute ? 0 : 1; D().st = Date.now(); save.put(); menu(true); ping(660, .12); }
  if (x.do === 'how') how(); if (x.do === 'learn') learn(); if (x.do === 'sign') signIn();
};
const signIn = async () => { if (await save.signIn('Your levels will be there on any device.') && !G) menu(); duel?.start(); };
const how = () => box('<h2>❓ How to play</h2><ol><li>Get the number on the screen to the <b>🎯 goal</b>.</li><li>You only have the keys you see, and only a few presses. Every press uses one up.</li><li>Some keys are strange! One chops off a digit, one turns the number backwards. Tap ❓ in a level to see what its keys do.</li><li>↩️ Undo and 🧹 Restart are free. Try things!</li><li>Stuck? Tap 💡 Hint. Levels you solve with no hints get a <b>✅</b>, and the others get a <b>💡</b>.</li><li><b>⏱️ My times</b> counts only your first try at each level, with 20 seconds added for each hint.</li><li>📬 In a challenge with a friend, the quicker time wins each round, and the match keeps going until one of you ends it. Playing a kid? Give them a <b>⚖️ head start</b> of 15, 30 or 60 seconds when you start the challenge.</li></ol>', [['👍 Got it', null, 'go']]);

// ---- a puzzle ----
function open(n) {
  const p = E.level(n), sp = !D().done[n] && D().sp?.[0] === n ? D().sp : [n, 0, 0]; P = null; G = { n, b: new Board(p), h: sp[2], t: sp[1], hint: -1 }; window.jgUsage?.start(); start();
  const fresh = p[3].filter((k) => !'d+-x/'.includes(k[0]) && !D().saw.includes(k[0]));   // a key they haven't met
  if (fresh.length) { D().saw += fresh.map((k) => k[0]).join(''); save.put(); box(`<h2>🆕 New key${fresh.length > 1 ? 's' : ''}!</h2>${helpList([0, 0, 0, fresh])}`, [['👍 Got it', null, 'go']]); }
}
function start() { $('start').hidden = true; $('msg').textContent = ''; draw(); }
function draw() {
  const { b } = G; $('title').textContent = P ? '🎓 Practice' : G.duel ? `📬 ${G.i + 1} of ${G.list.length} · vs ${G.duel.name}` : `Level ${G.n}`;
  $('stars').textContent = P ? '' : G.duel ? duelTime() : '';
  $('screen').innerHTML = screenHTML(b.p, b.st, b.used, { won: b.won, note: b.won ? '🎉 You got it!' : b.left <= 0 ? 'Out of presses! Undo or restart' : '' }); $('pad').innerHTML = keysHTML(b.p, b.st, { hint: G.hint, off: b.won });
  $('undo').disabled = $('clear').disabled = !b.used || b.won || !!P; $('hint').disabled = b.won || !!P; const stuck = b.left <= 0 && !b.won; $('undo').classList.toggle('hot', stuck); $('clear').classList.toggle('hot', stuck); if (P) tip();
}
function tap(i) {
  if (!G || G.b.won) return; const { b } = G, k = b.p[3][i]; if (!k) return;
  if (P && i !== P.want) { ping(190, .2); toast('Tap the glowing key'); return; } if (P?.wait) return;
  if (b.left <= 0) { ping(190, .2); toast('No presses left. Tap ↩️ Undo or 🧹 Restart'); return; }
  if (!b.press(i)) { ping(190, .2); toast(why(b.st, k), 2200); const e = document.querySelector(`[data-key="${i}"]`); e?.classList.remove('shake'); void e?.offsetWidth; e?.classList.add('shake'); return; }
  G.hint = -1; $('msg').textContent = ''; ping(420 + 60 * b.used, .1); if (P) P.s++; keepDuel(); draw(); if (b.won) win();
}
$('pad').onclick = (e) => { const i = e.target.closest('[data-key]')?.dataset.key; if (i != null) tap(+i); };
const undo = () => { if (P || !G?.b.undo()) return; G.hint = -1; ping(330, .1); keepDuel(); draw(); }; $('undo').onclick = undo; $('clear').onclick = () => { if (P) return; G.b.clear(); G.hint = -1; ping(260, .14); keepDuel(); draw(); };
$('hint').onclick = () => { if (P || !G || G.b.won || G.hint >= 0) return; const h = G.b.hint(); if (!h) return; G.h++; if (!G.duel && !D().done[G.n]) { D().hl = G.n; keepTime(); } if (G.duel) { G.pen += E.PEN; toast('+20 seconds'); } G.hint = h.key; $('msg').textContent = h.back ? `💡 That way was stuck, so I took back ${h.back}. Now try the glowing key` : '💡 Try the glowing key'; ping(880, .2); keepDuel(); draw(); };
$('menu').onclick = () => { if (P) { coach.exit(); return; } if (G?.duel) { duelMenu(); return; } keepTime(); menu(); };
$('help').onclick = () => { if (G && !P) box(`<h2>❓ These keys</h2>${helpList(G.b.p, G.b.st)}`, [['👍 Got it', null, 'go']]); else how(); };
addEventListener('keydown', (e) => { if (!G || $('dlg').open || document.getElementById('cloudLogin') || e.ctrlKey || e.metaKey || e.altKey || !$('start').hidden) return; if (e.key === 'Backspace') { e.preventDefault(); undo(); } });
setInterval(() => { if (!G || G.b.won || P) return; if (G.duel) $('stars').textContent = duelTime(); else if (!document.hidden && !$('dlg').open) G.t++; }, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) keepTime(); });
function win() {
  if (P) return; tune(); const me = G;
  if (G.duel) { confetti(16); if (G.i < G.list.length - 1) { setTimeout(() => { if (G !== me) return; G.i++; G.b = new Board(G.list[G.i]); keepDuel(); draw(); }, 800); return; } const ms = Date.now() - G.duel.t0 + G.pen * 1000; $('stars').textContent = duelClock(ms); setTimeout(() => { if (G === me) duel.finish(ms); }, 1300); return; }
  const s = E.mark(D(), G.n, G.h), was = D().done[G.n], t = Math.max(1, G.t), help = E.PEN * G.h; D().done[G.n] = { s, t: Math.min(t, was?.t || 86400), f: was ? was.f || was.t : t + help, u: Date.now() }; if (D().sp?.[0] === G.n) delete D().sp; save.put(); confetti(50); const up = E.nextUp(D().done);
  setTimeout(() => {
    if (G !== me) return; const btns = [up && many() < E.COUNT ? [`▶️ Level ${up}`, () => open(up), 'go'] : ['👑 You solved them all!', () => menu(), 'go']];
    if (!save.user()) btns.push(['🔑 Sign in to keep your levels', signIn]); btns.push(['☰ All levels', () => menu()]);
    box(`<h2>${show(me.b.st.v)}! You got it!</h2><p>Solved in ${clock(t)}${was ? ` · first time ${clock(D().done[me.n].f)}` : help ? ` + ${clock(help)} for 💡 = <b>${clock(t + help)}</b>` : ''}</p>${placeHTML('calc_quest', many())}`, btns);
  }, 1100);
}

// ---- 🎓 Learn to play ----
function learn() { coach ||= new window.JGCoach({ name: '🧮 Calc Quest', avoid: '#calc', onExit: () => menu() }); P = { s: 0, want: 0, wait: true }; G = { n: 0, b: new Board(TEACH), h: 0, t: 0, hint: -1 }; document.body.classList.add('prac'); start(); }
const TEACH = [4, 21, 3, [['d', 2], ['-', 3], ['r']]];
function tip() {
  const at = { where: innerWidth < 900 ? 'top' : undefined };
  // 4 − 3 = 1 → 12 → 21
  const T = [['Get to the goal!', '<p>You have <b>4</b>. The goal is <b>21</b>. There are only 3 keys, and you get <b>3 presses</b>.</p>', '.scr'], ['Take away 3', '<p>4 take away 3 is <b>1</b>. Tap <b>−3</b>.</p>', '[data-key="1"]', 1], ['Put a 2 on the end', '<p>This key doesn’t add 2. It writes a 2 on the end, so 1 turns into <b>12</b>.</p>', '[data-key="0"]', 0], ['Turn it backwards!', '<p>12 backwards is <b>21</b>. That’s the goal!</p>', '[data-key="2"]', 2]];
  if (P.wait) { P.want = -1; coach.show({ key: 'a', ...at, step: '1/4', title: T[0][0], body: T[0][1], point: T[0][2], next: () => { P.wait = false; draw(); } }); return; }
  if (P.s > 2) { coach.done({ title: '🎉 21! You did it!', body: '<p>New keys turn up as you go. Tap ❓ any time to see what they do. Undo is free, so try things!</p>', buttons: [['▶️ Play for real', () => { coach.close(); document.body.classList.remove('prac'); open(E.nextUp(D().done) || 1); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] }); return; }
  const [title, body, point, want] = T[P.s + 1]; P.want = want; coach.show({ key: 's' + P.s, ...at, step: `${P.s + 2}/4`, title, body, point });
}
menu();

// ---- 📬 Challenge a friend: the same puzzles for both, one after the other (../pinochle/js/duel.js) ----
const DKEY = 'calcQuest.v1.duel';   // where I am, in case the page closes
const duelTime = () => duelClock(Date.now() - G.duel.t0 + G.pen * 1000).replace(/\.\d/, '');
function keepDuel() { if (!G?.duel) return; try { localStorage.setItem(DKEY, JSON.stringify({ at: G.duel.t0, i: G.i, m: G.b.moves, pen: G.pen })); } catch (e) { /* private mode */ } }
const duelMenu = () => box('<h2>⏱️ The clock keeps going!</h2><p>You can come back to this, but the time doesn’t stop.</p>', [['▶️ Keep playing', null, 'go'], ['☰ Leave it for now', () => { keepDuel(); duel.close(); }], ['🏳️ Give up this round', () => { duel.finish(-1); }]]);
(async () => {
  const link = new URLSearchParams(location.search).get('g');
  if (!await accounts()) { const c = document.querySelector('[data-duel]'); if (c) c.innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const M = await import('../pinochle/js/duel.js'); duelClock = M.clock;
  duel = new M.Duel({ game: 'calc-quest', label: '🧮 Calc Quest', signIn: (why) => save.signIn(why), stop: () => menu(),
    options: [['diff', 'How hard?', { easy: '🐣 Easy', medium: '🙂 Medium', hard: '🔥 Hard', mix: '🎲 Mix' }, 'easy'], ['n', 'Puzzles in each round', { 1: '1', 3: '3', 5: '5' }, 3]],
    puzzle: (o) => E.makeSet(o.diff, +o.n || 3),
    play: (z, d) => {
      const list = z.filter(E.okPuzzle); let was = null; try { was = JSON.parse(localStorage.getItem(DKEY)); } catch (e) { /* */ } if (was?.at !== d.t0) was = null; const i = Math.min(+was?.i || 0, list.length - 1);
      P = null; G = { n: 0, list, i, b: new Board(list[i], was?.m || []), h: 0, t: 0, hint: -1, pen: +was?.pen || 0, duel: d }; start(); $('msg').textContent = '💡 A hint adds 20 seconds'; if (G.b.won) win();
    } });
  if (link) duel.open(link); else duel.start();
  if (!link && window.jgUsage?.last() === 'duel') window.jgUsage.scrollToLast(() => (G ? null : document.querySelector('[data-duel]')));   // a challenge was the last thing played
})().catch((e) => console.warn('duel', e));
