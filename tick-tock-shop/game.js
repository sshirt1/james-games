// 🧁 Order Up Bakery (once Tick Tock Shop; the folder, save key and table keep the old name): the screens.
// The bakery's rules are in bake.js, one level's play in shift.js, the kids' learning games in learn.js, coins in coins.js.
import { NAME, MODES, BASES, TOPS, DRINKS, UPGRADES, emoji, label, isDrink, owned, kitchen, plan, dayKey, freeToday, dailyCoins } from './bake.js';
import { Shift } from './shift.js';
import { CLOCK, MONEY, medals, finished, summary, purse, empty, merge } from './engine.js';
import { LEARN, REQUIRED, runLearn, stopLearn, playing, key } from './learn.js';
import { $, esc, box, toast, note, good, oops, tada, confetti, pick } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const save = smallSave({ game: 'tick_tock_shop', key: 'tickTockShop.v1', empty, merge, changed: () => { if (!S && !playing() && !$('start').hidden) menu(view); } });
const D = () => save.data, M = ['▫️', '🥈', '🥇'], dots = (n, of) => '●'.repeat(n) + '○'.repeat(of - n);
let view = 'home', S = null, G = null, sel = -1, coach = null, raf = 0, last = 0, paused = false;
const UP = Object.fromEntries(UPGRADES.map((u) => [u[0], u]));
const ready = () => UPGRADES.filter(([k, , , , p]) => owned(D().up, k) < p.length && p[owned(D().up, k)] <= purse(D())).length;
const stamp = (lv, mode) => '⭐'.repeat(D().st[(mode === 'kid' ? 'k' : 'p') + lv] || 0);

// ---- the start screen, upgrades and learning games list ----
function daily() {
  const d = D(), t = dayKey(); if (d.daily === t) return; const c = dailyCoins(Math.max(d.lv.kid, d.lv.pro)); d.daily = t; d.earned += c; save.put(); setTimeout(() => { tada(); confetti(30); toast(`🎁 Welcome back! +${c} 🪙`, 2600); }, 300);
}
function menu(to = 'home') {
  stopPlay(); stopLearn(); view = to; $('title').textContent = `🧁 ${NAME}`; $('hud').textContent = ''; const d = D(), c = purse(d), f = UP[freeToday()]; $('start').hidden = false; $('play').className = ''; $('play').innerHTML = ''; $('play').onclick = null;
  if (to === 'home') {
    daily(); const r = ready();
    $('start').innerHTML = `<div class="card"><h2>🧁 ${NAME}</h2><p>Bake, top and serve every order!</p><p class="purse">🪙 ${purse(d)}</p>
      <div class="modes">${Object.entries(MODES).map(([m, [e, n]]) => `<button class="mode ${m}" data-go="${m}"><i>${e}</i><b>${n}</b><span>Level ${d.lv[m]}</span><small>${m === 'kid' ? 'Easier, with learning games' : 'Just the bakery. It gets harder!'}</small></button>`).join('')}</div>
      <button class="wide up" data-do="up">🛠️ Upgrades${r ? ` <span class="badge">${r} ready</span>` : ''}</button><p class="free">🎁 Free today: ${f[1]} ${f[2]}</p>
      <button class="wide" data-do="games">🧠 Learning games</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
      ${save.user() ? '<p>☁️ Your bakery is saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your bakery</button>'}<a class="wide" href="../">🏠 All games</a></div>`;
  } else if (to === 'up') {
    $('start').innerHTML = `<div class="card"><h2>🛠️ Upgrades</h2><p class="purse">🪙 ${c}</p><div class="ups">${UPGRADES.map(([k, e, n, what, p]) => { const o = owned(d.up, k), max = o >= p.length; return `<div class="upg"><i>${e}</i><div><b>${n}</b> <span class="dots">${dots(o, p.length)}</span>${k === f[0] && !max ? '<span class="badge">🎁 +1 free today</span>' : ''}<small>${what}</small></div><button data-buy="${k}" ${max || p[o] > c ? 'disabled' : ''}>${max ? '✅ All' : `🪙 ${p[o]}`}</button></div>`; }).join('')}</div>
      <p><small>Earn coins by serving customers. Come back each day for free coins, and play 🧠 learning games for more.</small></p><button class="wide go" data-do="home">👍 Done</button></div>`;
  } else if (to === 'games') {
    const fin = [finished(d, 'clock'), finished(d, 'money')];
    $('start').innerHTML = `<div class="card"><h2>🧠 Learning games</h2><p>+10 🪙 each time!</p><div class="games">${LEARN.map(([k, e, n]) => `<button data-learn="${k}"><i>${e}</i>${n}</button>`).join('')}</div>
      <button class="wide" data-do="report">📈 My clock and money levels</button>${fin[0] || fin[1] ? '<button class="wide" style="background:#ffd43b" data-do="cert">🏅 Print my certificate</button>' : ''}<button class="wide go" data-do="home">↩️ Back</button></div>`;
  }
  $('start').scrollTop = 0;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.go) start(x.go, D().lv[x.go]);
  if (x.do === 'home' || x.do === 'up' || x.do === 'games') menu(x.do);
  if (x.buy) { const [k, em, n, , p] = UP[x.buy], o = owned(D().up, k); if (o < p.length && purse(D()) >= p[o]) { D().up[k] = o + 1; save.put(); tada(); confetti(24); toast(`${em} ${n}: level ${o + 1}!`, 2000); menu('up'); } }
  if (x.learn) { $('start').hidden = true; runLearn(x.learn, { data: D(), put: save.put, done: () => menu('games') }, false); }
  if (x.do === 'report') report(); if (x.do === 'cert') cert(); if (x.do === 'learn') practice();
  if (x.do === 'sign' && await save.signIn('Your bakery will be there on any device.')) menu();
  if (x.do === 'how') box(`<h2>❓ How to play</h2><p>Customers come in with orders. Tap a treat to <b>bake</b> it. When it’s on a plate, tap toppings to add them, then tap the customer to <b>serve</b> it.</p><p>Be quick! Customers leave if they wait too long, and quick service earns tips. Reach ⭐ to finish the level.</p><p>Spend coins on 🛠️ upgrades: more ovens, more plates, comfy chairs and more.</p><p><b>🧒 Little Shopkeeper</b> is easier, with a learning game after each level. <b>👩‍🍳 Head Baker</b> is just the bakery, and it gets harder.</p><h3>🪙 The coins</h3>${key()}`, [['👍 Got it', null, 'go']]);
};

// ---- a level ----
function start(mode, lv) {
  const d = D(); if (mode === 'kid' && lv > 1 && d.lq < lv - 1) { toast('First, a quick learning game!', 2200); return learnAfter(lv - 1, () => start(mode, lv)); }
  G = { mode, lv }; sel = -1; S = new Shift(plan(lv, mode === 'kid'), kitchen(d.up, mode === 'kid')); $('start').hidden = true; window.jgUsage?.start(); go();
}
function go() { $('play').className = 'bake'; $('play').onclick = tap; draw(); cancelAnimationFrame(raf); last = performance.now(); paused = false; raf = requestAnimationFrame(loop); }
function stopPlay() { cancelAnimationFrame(raf); S = null; G = null; if (coach) coach.close(); }
function loop(t) {
  if (!S) return; raf = requestAnimationFrame(loop); const dt = Math.min(.25, (t - last) / 1000); last = t; if (paused || document.hidden) return;
  S.tick(dt); if (S.ev.length) { const ev = S.ev.splice(0); for (const e of ev) on(e); if (S) draw(); } else bars();
}
function on(e) {
  if (e.k === 'arrive') note(880, .06);
  if (e.k === 'ready') note(1320, .08, 0, 'sine');
  if (e.k === 'plate' && sel < 0 && !isDrink(S.plates[e.i].b)) sel = e.i;
  if (e.k === 'leave') { oops(); toast('😠 A customer got tired of waiting', 1600); }
  if (e.k === 'got') good();
  if (e.k === 'paid') { good(); note(1568, .1, .1); float(`+${e.m} 🪙`, `[data-s="${e.i}"]`); }
  if (e.k === 'end') { const g = G; setTimeout(() => G === g && !g.fixed && S?.done && end(e.stars), 500); }
}
const item = (it, got) => `<span class="it${got ? ' got' : ''}"><span class="b">${emoji(it.b)}</span>${it.t.length ? `<span class="tp">${it.t.map(emoji).join('')}</span>` : ''}</span>`;
function draw() {
  const p = S.p, top = p.goal[2] * 1.12, w = (n) => Math.min(100, n / top * 100), k = S.k;
  $('title').textContent = G.fixed ? '🎓 Practice' : `${MODES[G.mode][0]} Level ${G.lv}`; $('hud').textContent = `🪙 ${S.coins}`;
  const tops = TOPS.filter((t) => G.fixed ? t[0] === 'choc' : t[3] <= (G.mode === 'kid' ? Math.ceil(G.lv * .8) : G.lv)), bases = BASES.filter((b) => G.fixed ? b[0] === 'cupcake' : b[5] <= G.lv), drinks = DRINKS.filter((x) => !G.fixed && x[5] <= G.lv);
  $('play').innerHTML = `<div class="goal"><i id="gl" style="width:${w(S.coins)}%"></i>${p.goal.map((g, i) => `<b style="left:${w(g)}%">${'⭐'.repeat(i + 1)}</b>`).join('')}</div>
    <div class="seats" style="--n:${p.seats}">${S.seats.map((c, i) => c ? `<button class="cust" data-s="${i}"><i>${c.face}</i><span class="bub">${c.order.map((it, j) => item(it, c.got[j])).join('')}</span><span class="pat"><i data-pt="${i}"></i></span></button>` : `<div class="cust empty">${S.next < p.people.length ? '🚪' : ''}</div>`).join('')}</div>
    <div class="label">🍽️ Counter</div><div class="counter">${S.plates.map((pl, i) => `<button class="plate${sel === i && pl ? ' sel' : ''}" data-pl="${i}" ${pl ? '' : 'disabled'}>${pl ? item(pl) : ''}</button>`).join('')}<button class="trash" data-a="toss" aria-label="Throw away" ${sel >= 0 && S.plates[sel] ? '' : 'disabled'}>🗑️</button></div>
    <div class="kitchen">${S.ovens.map((o, i) => `<div class="oven${o && o.t <= 0 ? ' full' : ''}"><span>${o ? emoji(o.b) : '🔥'}</span><i data-ov="o${i}" style="width:${o ? Math.min(100, (1 - o.t / o.of) * 100) : 0}%"></i></div>`).join('')}${drinks.length ? S.machines.map((o, i) => `<div class="oven drink${o && o.t <= 0 ? ' full' : ''}"><span>${o ? emoji(o.b) : '🚰'}</span><i data-ov="m${i}" style="width:${o ? Math.min(100, (1 - o.t / o.of) * 100) : 0}%"></i></div>`).join('') : ''}</div>
    <div class="pantry"><div class="row">${bases.map((b) => `<button data-bake="${b[0]}" aria-label="Bake a ${b[2]}">${b[1]}</button>`).join('')}${drinks.map((x) => `<button class="dk" data-bake="${x[0]}" aria-label="Pour ${x[2]}">${x[1]}</button>`).join('')}</div>
      <div class="row tops">${tops.map((t) => `<button data-top="${t[0]}" aria-label="Add ${t[2]}">${t[1]}</button>`).join('')}</div></div>`;
  bars(); tips();
}
function bars() {
  if (!S) return; S.seats.forEach((c, i) => { const e = document.querySelector(`[data-pt="${i}"]`); if (c && e) { const f = Math.max(0, c.left / c.wait); e.style.width = f * 100 + '%'; e.className = f < .25 ? 'low' : f < .5 ? 'mid' : ''; } });
  [['o', S.ovens], ['m', S.machines]].forEach(([n, l]) => l.forEach((o, i) => { const e = document.querySelector(`[data-ov="${n}${i}"]`); if (e && o) e.style.width = Math.min(100, (1 - o.t / o.of) * 100) + '%'; }));
}
function float(t, at) { const el = document.querySelector(at), f = document.createElement('div'); f.className = 'float'; f.textContent = t; const r = el?.getBoundingClientRect(); f.style.left = (r ? r.left + r.width / 2 : innerWidth / 2) + 'px'; f.style.top = (r ? r.top : 120) + 'px'; document.body.append(f); setTimeout(() => f.remove(), 1300); }
function nope(b, t) { oops(); if (b) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); } if (t) toast(t, 1600); }
function tap(e) {
  const b = e.target.closest('button'); if (!b || !S || S.done || paused) return; const x = b.dataset; if (G.fixed && !allowed(x)) return;
  if (x.bake) { if (S.bake(x.bake)) note(520, .06); else nope(b, isDrink(x.bake) ? 'The drink machine is busy.' : 'All the ovens are busy.'); }
  if (x.pl != null) { const i = +x.pl; sel = sel === i ? -1 : i; note(700, .04); }
  if (x.top) { let i = sel >= 0 && S.plates[sel] && !isDrink(S.plates[sel].b) ? sel : -1; if (i < 0) { const can = S.plates.map((p, j) => (p && !isDrink(p.b) ? j : -1)).filter((j) => j >= 0); if (can.length === 1) i = sel = can[0]; }
    if (i < 0) nope(b, S.plates.some(Boolean) ? 'Tap a treat on the counter first.' : 'Bake something first!'); else if (S.top(i, x.top)) note(990, .05); else nope(b, S.plates[i].t.includes(x.top) ? `It already has ${emoji(x.top)}.` : 'That’s enough toppings!'); }
  if (x.s != null) { const s = +x.s; let i = sel >= 0 && S.fits(s, sel) >= 0 ? sel : S.plates.findIndex((_, j) => S.fits(s, j) >= 0);
    if (i >= 0) { S.serve(s, i); sel = -1; } else nope(b, sel >= 0 && S.plates[sel] ? 'That’s not what they ordered.' : 'Make what they ordered first.'); }
  if (x.a === 'toss' && sel >= 0) { S.toss(sel); sel = -1; note(300, .08); }
  if (S && !S.done) { const ev = S.ev.splice(0); for (const v of ev) on(v); draw(); }
}
function end(st) {
  const d = D(), g = G, c = S.coins, ok = st > 0, k = (g.mode === 'kid' ? 'k' : 'p') + g.lv, happy = S.happy, lost = S.lost; stopPlay(); d.earned += c; d.days++; d.best = Math.max(d.best, c); if (st > (d.st[k] || 0)) d.st[k] = st; if (ok && d.lv[g.mode] === g.lv) d.lv[g.mode] = g.lv + 1; save.put();
  if (ok) { tada(); confetti(st * 15); } else oops(); const r = ready();
  const btns = ok ? (g.mode === 'kid' ? [['🧠 Next: a learning game', () => learnAfter(g.lv, () => menu()), 'go'], ['☰ Menu', () => learnAfter(g.lv, () => menu())]] : [['▶️ Next level', () => start(g.mode, g.lv + 1), 'go'], [`🛠️ Upgrades${r ? ` (${r} ready)` : ''}`, () => menu('up')], ['☰ Menu', () => menu()]])
    : [['🔁 Try again', () => start(g.mode, g.lv), 'go'], [`🛠️ Upgrades${r ? ` (${r} ready)` : ''}`, () => menu('up')], ['☰ Menu', () => menu()]];
  box(`<div class="stars">${[0, 1, 2].map((i) => (i < st ? '⭐' : '☆')).join('')}</div><h2>${ok ? `Level ${g.lv} done!` : 'So close!'}</h2><p style="font-size:24px">You earned 🪙 ${c}</p><p>😊 ${happy} happy${lost ? ` · 😠 ${lost} left` : ''}</p>${ok ? '' : '<p>Reach ⭐ to finish the level. Upgrades can help!</p>'}`, btns);
}
// a learning game after kids level lv (required before the next one)
function learnAfter(lv, then) {
  const d = D(); if (d.lq >= lv) return then(); $('start').hidden = true; const [id] = LEARN[(lv - 1) % LEARN.length];
  runLearn(id, { data: d, put: save.put, done: () => { d.lq = Math.max(d.lq, lv); save.put(); then(); } }, true);
}
$('back').onclick = () => {
  if (G?.fixed) return coach.exit();
  if (S && !S.done) { paused = true; return box('<h2>Leave this level?</h2><p>The coins from this level won’t count.</p>', [['🚪 Leave', () => menu(), ''], ['▶️ Keep playing', () => { paused = false; last = performance.now(); }, 'go']]); }
  if (playing()) return box('<h2>Stop this game?</h2><p>You can play it another time.</p>', [['🚪 Stop', () => menu(), ''], ['▶️ Keep playing', null, 'go']]);
  menu();
};

// ---- 🎓 learn to play: one customer, one cupcake with chocolate ----
function practice() {
  coach ||= new window.JGCoach({ name: `🧁 ${NAME}`, avoid: '.seats, .pantry, .counter', onExit: () => { coach.close(); menu(); } });
  G = { mode: 'kid', lv: 1, fixed: true }; sel = -1; const p = { lv: 1, kid: true, seats: 1, people: [{ at: 0, order: [{ b: 'cupcake', t: ['choc'] }], wait: 1e6, face: '🐻' }], total: 11, goal: [5, 8, 11] };
  S = new Shift(p, { ...kitchen({}, true), bake: .5 }); $('start').hidden = true; go();
}
const step = () => (!S ? 'done' : S.happy ? 'done' : S.plates[0]?.t.includes('choc') ? 'serve' : S.plates[0] ? 'top' : S.ovens[0] ? 'wait' : 'bake');
const allowed = (x) => ({ bake: x.bake === 'cupcake', top: x.top === 'choc', serve: x.s === '0' })[step()];
function tips() {
  if (!G?.fixed) return; const s = step();
  if (s === 'done') return coach.done({ title: '🎉 You served your first customer!', body: '<p>Customers pay coins, and quick service earns tips. Spend coins on 🛠️ upgrades to make your bakery faster.</p>', buttons: [['▶️ Play for real', () => { coach.close(); start('kid', D().lv.kid); }], ['🔁 Practice again', () => practice()]] });
  const T = { bake: ['🧁 Bake it', '<p>The bear wants a <b>cupcake with chocolate</b>. Tap 🧁 to bake a cupcake.</p>', '[data-bake="cupcake"]'], wait: ['🔥 Baking…', '<p>It’s in the oven. Wait a moment!</p>', '.oven'], top: ['🍫 Add the topping', '<p>The cupcake is on the counter. Tap 🍫 to add chocolate.</p>', '[data-top="choc"]'], serve: ['😋 Serve it', '<p>That’s just what the bear wants. Tap the bear to serve it!</p>', '[data-s="0"]'] }[s];
  coach.show({ key: s, title: T[0], body: T[1], point: T[2] });
}

// ---- 📈 clock and money levels, and 🏅 certificates (names are typed here just to print, and never saved) ----
const table = () => [['clock', '🕰️ Clocks', CLOCK], ['money', '🪙 Money', MONEY]].map(([k, n, L]) => `<table><tr><th>${n}</th><th></th><th>Right</th><th>Time</th></tr>${L.map((x, i) => { const s = summary(D(), k, i); return `<tr${D()[k] === i ? ' class="now"' : ''}><td>${i + 1}. ${x}</td><td>${M[medals(D(), k)[i]]}</td><td>${s ? s.right + '%' : '–'}</td><td>${s ? s.secs + ' sec' : '–'}</td></tr>`; }).join('')}</table>`).join('');
const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
function report() { box(`<h2>📈 My progress</h2><p>🥇 right and quick · 🥈 right</p>${table()}<p><small>From the last 10 answers at each level. “Right” means on the first try.</small></p>`, [['🖨️ Print this', () => named((n) => print(`<h1>${NAME}</h1><h2>${n ? `${n}’s progress` : 'Progress report'}</h2><p>${today()}</p>${table()}<p>🥇 right and quick · 🥈 right · from the last 10 answers at each level, on the first try</p>`))], ['👍 OK', null, 'go']]); }
function named(go) { const d = box('<h2>🖨️ Whose name goes on it?</h2><input id="nm" maxlength="40" autocomplete="off" aria-label="Name" placeholder="Name (or leave it blank)">', [['🖨️ Print', () => go(esc($('nm').value.trim())), 'go'], ['↩️ Back', null]]); d.querySelector('#nm').focus(); }
function cert() {
  const c = finished(D(), 'clock'), m = finished(D(), 'money'); if (!c && !m) return; const both = c && m, gold = (c || 2) === 2 && (m || 2) === 2, what = both ? 'telling time and counting money' : c ? 'telling time' : 'counting money';
  named((n) => print(`<div class="cert"><div class="big">${gold ? '🥇' : '🥈'}</div><p>This certificate is proudly given to</p><h1>${n || '______________________'}</h1><p>for finishing all ${both ? 16 : 8} levels of</p><h2>${what}</h2><p>and becoming a <b>${both ? 'Master Shopkeeper' : c ? 'Master Timekeeper' : 'Master Cashier'}</b>${gold ? ', right and quick' : ''}!</p><p class="big">${both ? '🕰️ 🪙' : c ? '🕰️' : '🪙'}</p><p>${today()} · ${NAME} at James Games</p></div>`));
}
function print(html) { $('paper').innerHTML = html; setTimeout(() => window.print(), 150); }
menu();
