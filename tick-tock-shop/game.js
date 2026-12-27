// 🕰️ Tick Tock Shop: the screens. Questions, the shop and saves are in engine.js.
import { CLOCK, MONEY, TOP, COINS, THINGS, question, say, usd, change, adjust, purse, guests, empty, merge } from './engine.js';
import { $, box, toast, note, good, oops, tada, confetti, pick } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const save = smallSave({ game: 'tick_tock_shop', key: 'tickTockShop.v1', empty, merge, changed: () => { if (!G) menu(); } });
let G = null, Q = null, coach = null, timer = 0; const D = () => save.data, PER_DAY = 8;
const shop = (cls = '') => `<div class="shop ${cls}">${THINGS.map(([e], i) => (D().own[i] ? `<span>${e}</span>` : '')).join('') || '<span style="grid-column:1/-1;font-size:18px;align-self:center">Your shop is empty. Let’s fill it up!</span>'}</div>`;

function menu() {
  G = Q = null; clearTimeout(timer); const d = D(), c = purse(d), nx = THINGS.map((t, i) => [t, i]).find(([, i]) => !d.own[i]);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><h2>Tick Tock Shop</h2><p>Help your customers and build the best shop in town!</p><div style="display:grid;place-items:center">${shop()}</div>${nx ? `<p>🪙 ${c}${c >= nx[0][2] ? ` · You can buy the ${nx[0][0]}!` : ` · ${nx[0][2] - c} more for the ${nx[0][0]}`}</p><div class="pbar"><i style="width:${Math.min(100, (c / nx[0][2]) * 100)}%"></i></div>` : '<p>👑 Your shop has everything!</p>'}
    <button class="wide go" data-go="mix">▶️ Open the shop</button><div class="two"><button class="wide" data-go="clock">🕰️ Just clocks</button><button class="wide" data-go="money">🪙 Just money</button></div>
    <button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>${save.user() ? '<p>☁️ Your shop is saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your shop</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🛍️ Decorate · 🪙 ${c}</h3><div class="store">${THINGS.map(([e, n, p], i) => `<button data-buy="${i}" class="${d.own[i] ? 'own' : ''}" ${d.own[i] || c < p ? 'disabled' : ''}><b>${e}</b>${n}<br>${d.own[i] ? '✅' : `🪙 ${p}`}</button>`).join('')}</div></div>
    <div class="card"><h3>🎚️ How tricky?</h3><p>It changes by itself as you play. You can also set it here.</p>${[['clock', '🕰️', CLOCK], ['money', '🪙', MONEY]].map(([k, e, L]) => `<div class="lvl"><button class="ic" data-lv="${k}:-1" aria-label="Easier" ${d[k] ? '' : 'disabled'}>➖</button><span>${e} <b>${d[k] + 1}. ${L[d[k]]}</b></span><button class="ic" data-lv="${k}:1" aria-label="Harder" ${d[k] < TOP ? '' : 'disabled'}>➕</button></div>`).join('')}</div>`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset, stay = () => { const y = $('start').scrollTop; menu(); $('start').scrollTop = y; };
  if (x.go) day(x.go);
  if (x.buy != null && purse(D()) >= THINGS[x.buy][2]) { const n = guests(D()).length; D().own[x.buy] = 1; save.put(); tada(); confetti(24); stay(); toast(guests(D()).length > n ? `${THINGS[x.buy][0]} It’s yours! A new customer is coming: ${guests(D()).at(-1)}` : `${THINGS[x.buy][0]} It’s yours!`, 2600); }
  if (x.lv) { const [k, n] = x.lv.split(':'); D()[k] = Math.min(TOP, Math.max(0, D()[k] + +n)); D().t = Date.now(); save.put(); stay(); }
  if (x.do === 'learn') learn(); if (x.do === 'sign' && await save.signIn('Your shop will be there on any device.')) menu();
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>Each day, 8 customers need help.</p><p>🕰️ The <b>short</b> hand shows the hour. The <b>long</b> hand shows the minutes.</p><p>🪙 Penny 1¢, nickel 5¢, dime 10¢, quarter 25¢.</p><p>Right on the first try earns the most coins. Spend them on things for your shop, and new customers will come!</p>', [['👍 Got it', null, 'go']]);
};

// ---- a day at the shop ----
function day(mode) { G = { mode, n: 0, len: PER_DAY, coins: 0, first: 0, streak: 0, run: { clock: 0, money: 0 }, last: '' }; $('start').hidden = true; window.jgUsage?.start(); ask(); }
function ask() {
  if (G.n >= G.len) return end(); const topic = G.mode === 'mix' ? (G.n % 2 ? 'money' : 'clock') : G.mode; let q = G.fixed ? G.fixed[G.n] : null; for (let i = 0; !q || (!G.fixed && i < 5 && q.kind === G.last); i++) q = question(topic, D()[topic]);
  G.last = q.kind; let who; do who = pick(guests(D())); while (who === G.who); G.who = who; Q = { ...q, first: true, tray: [], set: q.kind === 'set' ? q.t : null }; draw(); note(740, .08); note(988, .14, .09); tips();
}
function face(t, hands = true) {
  let s = `<svg class="clock" viewBox="0 0 200 200" role="img" aria-label="A clock"><circle cx="100" cy="100" r="95" fill="#e8590c"/><circle cx="100" cy="100" r="85" fill="#fffdf5"/>`;
  for (let i = 0; i < 60; i++) { const a = i * 6 * Math.PI / 180, r = i % 5 ? 80 : 76; s += `<line x1="${100 + Math.sin(a) * r}" y1="${100 - Math.cos(a) * r}" x2="${100 + Math.sin(a) * 84}" y2="${100 - Math.cos(a) * 84}" stroke="#4a2f1a" stroke-width="${i % 5 ? 1 : 3}"/>`; }
  for (let i = 1; i <= 12; i++) { const a = i * 30 * Math.PI / 180; s += `<text x="${100 + Math.sin(a) * 62}" y="${100 - Math.cos(a) * 62}" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="700" fill="#4a2f1a">${i}</text>`; }
  const h = t * .5, m = (t % 60) * 6; return s + (hands ? `<g id="hh" transform="rotate(${h} 100 100)"><line x1="100" y1="104" x2="100" y2="62" stroke="#1c7ed6" stroke-width="11" stroke-linecap="round"/></g><g id="mh" transform="rotate(${m} 100 100)"><line x1="100" y1="106" x2="100" y2="30" stroke="#e03131" stroke-width="6.500" stroke-linecap="round"/></g><circle cx="100" cy="100" r="7" fill="#4a2f1a"/>` : '') + '</svg>';
}
const coin = (v, a = '') => `<button class="coin c${v}" ${a} aria-label="${COINS[v]}">${v >= 100 ? COINS[v] : v + '¢'}${v < 100 ? `<small>${COINS[v]}</small>` : ''}</button>`, flat = (v) => coin(v, 'disabled').replace('<button', '<span').replace('</button', '</span');
const total = () => Q.tray.reduce((a, b) => a + b, 0), easy = () => D().money < 3 || Q.help || G.fixed;
function draw() {
  let h = `${shop('mini')}<div class="guest"><i>${G.who}</i><div class="say">${Q.text}</div></div>`; const ops = (f) => `<div class="ops">${Q.opts.map((o) => `<button data-o="${o}">${f(o)}</button>`).join('')}</div>`;
  if (Q.kind === 'read' || Q.kind === 'later' || Q.kind === 'earlier') h += face(Q.t) + ops(say);
  else if (Q.kind === 'set') h += `<div id="ck">${face(Q.set)}</div><div class="line"><button class="btn" data-mv="-60">🔵 ➖ hour</button><button class="btn" data-mv="60">🔵 ➕ hour</button>${Q.step < 60 ? `<button class="btn" data-mv="${-Q.step}">🔴 ➖ ${Q.step} min</button><button class="btn" data-mv="${Q.step}">🔴 ➕ ${Q.step} min</button>` : ''}<button class="btn go" data-a="check">✅ Done</button></div>`;
  else if (Q.kind === 'count') h += `<div class="line">${Q.coins.map(flat).join('')}</div>${ops(usd)}`;
  else h += `<div class="tray" id="tray"></div><div class="line">${Q.kinds.map((v) => coin(v, `data-c="${v}"`)).join('')}</div><button class="btn go" data-a="check">✅ ${Q.kind === 'pay' ? 'Pay' : 'Give change'}</button>`;
  $('play').innerHTML = h; $('title').textContent = G.fixed ? '🎓 Practice' : `Customer ${G.n + 1} of ${G.len}`; $('hud').textContent = `🪙 ${G.coins}`; if ($('tray')) tray(); if ($('ck')) drag();
}
function tray() { $('tray').innerHTML = (Q.tray.map((v, i) => coin(v, `data-off="${i}"`)).join('') || '<span>Tap the coins</span>') + (Q.tray.length && easy() ? `<b style="font-size:26px;margin-left:8px">= ${usd(total())}</b>` : ''); }
function setTo(t) { Q.set = ((t % 720) + 720) % 720; $('hh')?.setAttribute('transform', `rotate(${Q.set * .5} 100 100)`); $('mh')?.setAttribute('transform', `rotate(${(Q.set % 60) * 6} 100 100)`); }
function drag() {   // turn the hands with a finger: the one closest to the touch moves
  const e = $('ck').firstElementChild; let on = null; const ang = (v) => { const r = e.getBoundingClientRect(), x = v.clientX - r.left - r.width / 2, y = v.clientY - r.top - r.height / 2; return [(Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, Math.hypot(x, y) / (r.width / 2)]; }, gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  e.onpointerdown = (v) => { v.preventDefault(); e.setPointerCapture(v.pointerId); const [a, d] = ang(v), h = gap(a, Q.set * .5), m = gap(a, (Q.set % 60) * 6); on = Q.step === 60 || d < .5 && h < m + 25 || h + 12 < m ? 'h' : 'm'; };
  e.onpointermove = (v) => { if (!on) return; const [a] = ang(v), was = Q.set; if (on === 'h') setTo((Math.round((a - (Q.set % 60) * .5) / 30) * 60 + 720) % 720 + (Q.set % 60)); else { const m = (Math.round(a / 6 / Q.step) * Q.step) % 60, o = Q.set % 60; let h = Math.floor(Q.set / 60); if (m - o > 30) h--; else if (o - m > 30) h++; setTo(h * 60 + m); } if (Q.set !== was) note(300, .03, 0, 'square', .04); };
  e.onpointerup = e.onpointercancel = () => { on = null; };
}
$('play').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !Q || Q.done) return; const x = b.dataset;
  if (x.mv) { setTo(Q.set + +x.mv); note(360, .04); } if (x.c && Q.tray.length < 24) { Q.tray.push(+x.c); note(1200 + Math.random() * 200, .07); tray(); } if (x.off != null) { Q.tray.splice(+x.off, 1); note(500, .06); tray(); }
  if (x.o != null) { if (+x.o === Q.ans) { b.classList.add('yes'); right(); } else { b.classList.add('no'); b.disabled = true; wrong(); } }
  if (x.a === 'check') { const v = Q.kind === 'set' ? Q.set : total(); if (v === Q.ans) right(); else if (Q.kind !== 'set' && !v) toast('Tap some coins first.'); else wrong(v); }
});
function wrong(v) {
  Q.first = false; Q.miss = (Q.miss || 0) + 1; oops(); $('play').querySelector('.say').classList.remove('shake'); void $('play').offsetWidth; $('play').querySelector('.say').classList.add('shake');
  if (Q.kind === 'set') toast(Q.miss > 1 ? `The clock says ${say(v)}. We want ${say(Q.ans)}.` : '🔵 Short hand: the hour. 🔴 Long hand: the minutes.', 3200);
  else if (Q.kind === 'read') toast('🔵 Read the short hand first, then the 🔴 long one.', 2800); else if (Q.kind === 'later' || Q.kind === 'earlier') toast(Q.kind === 'later' ? 'Count forward around the clock.' : 'Count back around the clock.', 2600);
  else if (Q.kind === 'count') toast('Start with the biggest coins, then keep adding.', 2600); else { Q.help = true; tray(); toast(Q.kind === 'change' ? `Count up from ${usd(Q.price)} to ${usd(Q.paid)}.` : v > Q.ans ? 'That’s a little too much.' : 'We need a little more.', 2800); }
  if (Q.miss === 3) { if (Q.kind === 'set') setTo(Q.ans); else if (Q.tray && !Q.opts) { Q.tray = change(Q.ans, Q.kinds); tray(); } toast('Here’s one way. Tap ✅ to go on!', 2800); }
}
function right() {
  Q.done = true; good(); const d = D(), ok = Q.first; G.n++; if (G.fixed) { tips(); timer = setTimeout(ask, 1100); return; }
  G.streak = ok ? G.streak + 1 : 0; const pay = (ok ? 10 : 4) + (ok && G.streak >= 3 ? 5 : 0), was = d[Q.topic]; G.coins += pay; d.earned += pay; if (ok) G.first++;
  [G.run[Q.topic], d[Q.topic]] = adjust(G.run[Q.topic], was, ok); if (d[Q.topic] !== was) d.t = Date.now(); save.put(); $('hud').textContent = `🪙 ${G.coins}`; $('play').querySelector('.guest i').classList.add('pop');
  toast(d[Q.topic] > was ? `🎉 Level up: ${(Q.topic === 'clock' ? CLOCK : MONEY)[d[Q.topic]]}!` : `${pick(['Thank you!', 'Perfect!', 'You’re the best!', 'Just right!'])} +${pay} 🪙${G.streak >= 3 ? ' 🔥' : ''}`, 1500); timer = setTimeout(ask, 1250);
}
function end() {
  const g = G; Q = null; if (g.fixed) return tips(); const d = D(), tip = g.first >= g.len ? 20 : 0; d.earned += tip; d.days++; const best = g.coins + tip > d.best; d.best = Math.max(d.best, g.coins + tip); save.put(); tada(); if (tip) confetti(); const c = purse(d), can = THINGS.findIndex(([, , p], i) => !d.own[i] && p <= c);
  box(`<div style="font-size:52px">🌙</div><h2>The shop is closed!</h2><p style="font-size:24px">You earned 🪙 ${g.coins + tip}</p>${tip ? '<p>⭐ A perfect day! 20 bonus coins.</p>' : `<p>${g.first} of ${g.len} on the first try</p>`}${best && d.days > 1 ? '<p>🏆 Your best day yet!</p>' : ''}`, [...(can >= 0 ? [[`🛍️ Go shopping! ${THINGS[can][0]}`, () => { menu(); $('start').querySelector('.store').scrollIntoView({ block: 'center' }); }, 'go']] : []), ['▶️ Next day', () => day(g.mode), can >= 0 ? '' : 'go'], ['☰ Menu', menu]]);
}
$('back').onclick = () => { if (G?.fixed) return coach.exit(); menu(); };
// ---- 🎓 learn to play ----
function learn() {
  coach ||= new window.JGCoach({ name: '🕰️ Tick Tock Shop', avoid: '.ops, .clock, .tray', onExit: () => { clearTimeout(timer); coach.close(); menu(); } });
  G = { mode: 'mix', n: 0, len: 2, coins: 0, fixed: [{ topic: 'clock', kind: 'read', t: 180, ans: 180, opts: [180, 720 - 60, 240, 15], text: 'What time is it?' }, { topic: 'money', kind: 'pay', ans: 7, kinds: [5, 1], text: '🍪 This cookie costs <b>7¢</b>. Can you help me pay?' }] }; $('start').hidden = true; ask();
}
function tips() {
  if (!G?.fixed) return; if (G.n >= 2) return coach.done({ title: '🎉 Your shop is ready!', body: '<p>Help customers to earn 🪙 coins, then spend them on things for your shop.</p>', buttons: [['▶️ Play for real', () => { clearTimeout(timer); coach.close(); day('mix'); }], ['🔁 Practice again', () => { clearTimeout(timer); learn(); }]] });
  if (G.n === 0) coach.show({ key: 'a', title: '🕰️ Read the clock', body: '<p>The short blue hand points to the hour: <b>3</b>. The long red hand points straight up, so it’s 3:00.</p>', point: '[data-o="180"]' }); else coach.show({ key: 'b', title: '🪙 Pay with coins', body: '<p>Tap a <b>nickel</b> (5¢) and two <b>pennies</b> (1¢ each). Then tap ✅ Pay.</p>', point: '[data-c="5"]' });
}
menu();
