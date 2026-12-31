// 🧩 Daily Fours: the screens. The rules are in engine.js, the puzzles in puzzles.js, the account saves in supabase/daily_fours.sql.
import * as E from './engine.js';
import { dayCounts, countsText, plain } from './day.js';
import { accounts, openSignIn } from '../pinochle/js/cloudlogin.js';
const $ = (id) => document.getElementById(id), KEY = 'dailyFours.v1.';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
// S.days: { puzzle number: mistakes, or -1 for not solved } for puzzles played on their own day (these make the streak).
// S.old: the same for past puzzles (the best try). S.past: a past puzzle left in the middle. S.dirty: not on the account yet.
// Everything belongs on the account. The device keeps a working copy per account, so a dropped connection loses nothing.
// A guest's device keeps only today's board (so a reload doesn't lose it), which moves to the account when they sign in.
// Today's board has a key of its own (KEY + owner + '.cur'), so ✖ in the home page's Keep playing row can't delete a streak.
const fresh = () => ({ days: {}, old: {}, past: null, dirty: 0 });
let owner = read('pinochle.account')?.id || 'guest', acct = null, sync = '';
let S = load(owner);
let G = null, P = null, sel = [], coach = null, busy = false;
function load(o) { const x = { ...fresh(), ...(o === 'guest' ? {} : read(KEY + o)) }, c = board(read(`${KEY + o}.cur`)); if (o === 'guest' && c?.n === E.dayNumber()) { const k = E.look(c); if (k.over) x.days[c.n] = k.won ? k.wrong : -1; } return x; }
// a saved board, checked, with its words laid out (null if it makes no sense)
function board(b) {
  if (!b || !Number.isInteger(b.n) || b.n < 1 || !Array.isArray(b.tries)) return null;
  const g = E.newGame(b.n), ok = Array.isArray(b.order) && b.order.length === 16 && g.order.every((w) => b.order.includes(w)); if (ok) g.order = b.order;
  for (const t of b.tries) if (!Array.isArray(t) || !['yes', 'close', 'no'].includes(E.guess(g, t))) return null;
  return g;
}
const today = () => E.dayNumber(), guest = () => owner === 'guest';
const cur = () => board(read(`${KEY + owner}.cur`)), keepCur = (g) => write(`${KEY + owner}.cur`, g && { n: g.n, order: g.order, tries: g.tries, date: E.dateOf(g.n).toDateString(), over: E.look(g).over });
const keep = () => { if (!guest()) write(KEY + owner, S); };
function save(now) {
  if (P || !G) return; if (G.daily) keepCur(G); else S.past = E.look(G).over || !G.tries.length ? null : { n: G.n, order: G.order, tries: G.tries };
  if (guest()) return; S.dirty++; keep(); clearTimeout(send.t); send.t = setTimeout(send, now ? 0 : 3000);
}
// today's board: finished, in the middle, or new. One left from an earlier day becomes a past puzzle.
function todays() {
  const n = today(), c = cur();
  if (c && c.n < n) { if (c.tries.length && !E.look(c).over && !S.past) { S.past = { n: c.n, order: c.order, tries: c.tries }; S.dirty++; keep(); } keepCur(null); }
  return c?.n === n ? Object.assign(c, { daily: true }) : { ...E.newGame(n), daily: true };
}
const puz = () => P?.puzzle || E.puzzle(G.n), st = () => E.look(G, puz());
const day = (n, o = { month: 'short', day: 'numeric' }) => E.dateOf(n).toLocaleDateString('en-US', o);

function open(g) { G = g; P = null; sel = []; busy = false; $('start').hidden = true; document.body.classList.remove('prac'); say(E.look(g).over ? '' : 'Find four words that go together.'); if (!g.tries.length) { window.jgUsage?.start(); save(); } render(); scrollTo(0, 0); }
function say(t) { $('msg').textContent = t; }
function render() {
  const s = st(), p = puz(), shown = s.over ? [...s.found, ...p.map((_, i) => i).filter((i) => !s.found.includes(i))] : s.found;
  $('title').textContent = P ? '🎓 Practice' : `Daily Fours #${G.n}${G.daily ? '' : ` · ${day(G.n)}`}`;
  $('found').innerHTML = shown.map((i) => `<div class="g g${i}"><b>${p[i].name}</b><span>${p[i].words.join(', ')}</span></div>`).join('');
  $('grid').innerHTML = s.over ? '' : G.order.filter((w) => !s.found.includes(E.groupOf(p, w))).map((w) => `<button class="w" data-w="${w}" aria-pressed="${sel.includes(w)}">${w}</button>`).join('');
  fit();
  $('lives').hidden = $('acts').hidden = s.over; $('msg').hidden = s.over && !P;
  $('lives').innerHTML = `<span>Mistakes left:</span><span role="img" aria-label="${s.lives}">${'❤️'.repeat(s.lives)}${'🤍'.repeat(E.LIVES - s.lives)}</span>`;
  $('none').disabled = !sel.length; $('go').disabled = sel.length !== 4; $('mix').disabled = !!P;
  $('end').hidden = !s.over || !!P; if (s.over && !P) ending(s);
  if (P) tip();
}
// Each word as big as its tile allows
const pen = document.createElement('canvas').getContext('2d');
function fit() { pen.font = `700 100px ${getComputedStyle(document.body).fontFamily}`; for (const b of $('grid').children) { const wide = Math.max(...b.dataset.w.split(' ').map((x) => pen.measureText(x).width)) / 100; b.style.fontSize = `${Math.min(b.dataset.w.split(' ').length > 2 ? 18 : 25, (b.clientWidth - 9) / wide).toFixed(1)}px`; } }
document.fonts?.ready.then(fit);
addEventListener('resize', fit);
$('grid').addEventListener('click', (e) => {
  const w = e.target.closest('.w')?.dataset.w; if (!w || busy) return;
  if (P && !P.ok(w)) { say(P.nope); return; }
  if (sel.includes(w)) sel = sel.filter((x) => x !== w); else if (sel.length < 4) sel.push(w); else { say('That’s four already. Tap one to put it back.'); return; }
  render(); $('grid').querySelector(`[data-w="${w}"]`)?.focus({ preventScroll: true });
});
$('mix').onclick = () => { G.order = E.mixed(G.order, Math.floor(Math.random() * 1e9)); save(); render(); };
$('none').onclick = () => { sel = []; render(); };
$('go').onclick = () => {
  if (busy) return; const words = [...sel], r = E.guess(G, words, puz()); if (!r) return;
  if (r === 'again') { say('You already tried those four.'); return; }
  const s = st(); if (r === 'yes') { sel = []; say(s.over ? '' : ['Yes! That’s a group.', 'Two down, two to go!', 'Just one more!'][s.found.length - 1] || ''); } else say(r === 'close' ? '🤏 So close! Three of those go together.' : 'Not a group. Try another mix.');
  if (s.over && !P) finish(s); else save();
  if (r === 'yes' || s.over) { render(); return; }
  render(); busy = true; for (const b of $('grid').children) if (words.includes(b.dataset.w)) b.classList.add('no'); setTimeout(() => { busy = false; }, 450);
};
// 👥 how everyone did today: shown once this player is done
let C = null;
// 👥 and how my friends did on it (daily_fours_friends: me and friends, by name), once someone besides me has finished it
let F = null;
const said = (v) => (v === 0 ? '🌟 no mistakes' : v > 0 ? `✅ ${v} mistake${v > 1 ? 's' : ''}` : '❌ not solved');
const pals = (n) => (F?.n === n && F.list.some((x) => !x.me) ? `<div id="friendsToday" class="pals"><h3>👥 Your friends today</h3>${F.list.map((x) => `<div class="pal${x.me ? ' me' : ''}"><span>${x.me ? 'You' : esc(x.name)}</span><b>${said(x.v)}</b></div>`).join('')}</div>` : '<div id="friendsToday" hidden></div>');
const everyone = (n) => (C?.n === n && (C.played || C.solved) ? `<p id="everyone"><b>${countsText(C)}</b></p>` : '<p id="everyone" hidden></p>') + pals(n);
async function count() {
  const n = today(); if (count.busy) { count.more = true; return; } count.busy = true; count.more = false;
  try {
    const [c, f] = await Promise.all([dayCounts(n, me() ? acct.sb : null), me() ? rpc('daily_fours_friends', { p_n: n }).catch(() => null) : null]);
    C = { n, ...c }; F = f ? { n, list: f } : null;
    for (const e of document.querySelectorAll('#everyone')) e.outerHTML = everyone(n).replace(pals(n), '');
    for (const e of document.querySelectorAll('#friendsToday')) e.outerHTML = pals(n);
  } catch (e) { /* offline: no numbers */ }
  count.busy = false; if (count.more) count();
}
// A guest's result counts there too, once a day per browser. All that's sent is the day, the mistakes and a one-time random
// number (kept here as { n, v, id, sent }), so sending twice counts once, and it can be taken back when the day's result
// turns up on an account, which is counted by itself.
const TICKET = `${KEY}guest.count`, ticket = () => read(TICKET);
const playedHere = (n) => { try { return Object.keys(localStorage).some((k) => k.startsWith(KEY) && read(k)?.days?.[n] != null); } catch (e) { return true; } };
async function countGuest() {
  if (!guest() || countGuest.busy) return; const c = cur(), s = c && E.look(c); let k = ticket();
  if (s?.over && c.n === today() && k?.n !== c.n && !playedHere(c.n)) { k = { n: c.n, v: s.won ? s.wrong : -1, id: [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('') }; write(TICKET, k); }
  if (!k || k.sent || k.gone || ticket()?.id !== k.id) return;   // (no storage: it can't be remembered, so it isn't counted)
  countGuest.busy = true;
  try { await plain('daily_fours_guest', { p_id: k.id, p_n: k.n, p_v: k.v }); if (ticket()?.id === k.id) write(TICKET, { ...ticket(), sent: true }); } catch (e) { /* offline: next time */ }
  countGuest.busy = false;
}
async function uncountGuest(days) {
  const k = ticket(); if (!k || k.gone || days?.[k.n] == null) return;
  try { await plain('daily_fours_guest_undo', { p_id: k.id }); write(TICKET, { ...k, gone: true }); count(); } catch (e) { /* offline: next time */ }
}
function finish(s) {
  sel = []; const v = s.won ? s.wrong : -1;
  if (G.daily) S.days[G.n] ??= v; else if (!(S.old[G.n] >= 0) || (v >= 0 && v < S.old[G.n])) S.old[G.n] = v;
  save(true); if (guest() && G.daily) countGuest().then(count); scrollTo(0, 0);
}
function untilNext() { const n = new Date(), m = Math.ceil((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 6e4); return m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; }
const signUp = (why) => `<p style="margin:12px 0 0">${why}</p><button class="wide learn" data-a="signin">🔑 Sign in or make an account</button>`;
const cloud = () => `<p id="cloud" role="status">${sync === 'wait' ? '⏳ Not on your account yet. It will save when you’re back online.' : S.dirty ? '⏳ Saving to your account…' : `☁️ Saved on ${esc(acct?.account.user?.name || read('pinochle.account')?.name || 'your')}${acct?.account.user?.name || read('pinochle.account')?.name ? '’s' : ''} account`}</p>`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const numbers = () => { const k = E.streaks(S.days, today()), v = Object.values(S.days); return `<div class="nums"><div><b>🔥 ${k.now}</b>day streak</div><div><b>${k.best}</b>best streak</div><div><b>${v.filter((x) => x >= 0).length} of ${v.length}</b>solved</div></div>`; };
function ending(s) {
  $('end').innerHTML = `<h2>${s.won ? ['🎉 Perfect!', '🌟 Great job!', '👏 Nicely done!', '😅 Phew! You got it!'][s.wrong] : 'Good try!'}</h2>
    <p>${s.won ? (s.wrong ? `Solved with ${s.wrong} mistake${s.wrong > 1 ? 's' : ''}.` : 'Solved with no mistakes.') : 'The answers are above.'}</p>
    ${G.daily && G.n === today() ? everyone(G.n) : ''}<div class="dots" aria-hidden="true">${s.rows.map((r) => r.map((x) => E.DOTS[x]).join('')).join('<br>')}</div>
    ${guest() ? '' : (G.daily ? numbers() : '') + cloud()}<button class="wide play" data-a="share">📤 Share my result</button>
    <p style="margin:12px 0 0">${G.daily && G.n === today() ? `Sharing never gives away the words.<br>Next puzzle in <b>${untilNext()}</b>.` : 'Sharing never gives away the words.'}</p>
    ${guest() ? signUp('Playing as a guest, so this isn’t saved. Sign in to keep it, start a streak and earn medals!') : '<a class="wide" href="../stats/">🏅 Medals and leaderboard</a>'}
    ${G.n === today() ? '' : '<button class="wide" data-a="today">🧩 Today’s puzzle</button>'}<button class="wide" data-a="old">📅 Past puzzles</button><a class="wide" href="../">🏠 All games</a>`;
}
async function share() {
  const text = E.shareText(G, G.daily ? E.streaks(S.days, today()).now : 0, new URL('./', location.href).href.split('?')[0]);
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); ask('<h2>📋 Copied!</h2><p>Paste it in a message to your friends.</p><button class="wide play" data-v="x">👍 OK</button>'); }
  catch (e) { ask('<h2>📤 Copy this</h2><textarea readonly rows="8" style="width:100%;font:inherit"></textarea><button class="wide play" data-v="x">👍 Done</button>'); const t = $('dlg').querySelector('textarea'); t.value = text; t.select(); }
}
function ask(html, then) { const d = $('dlg'); d.innerHTML = html; d.onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v || e.target === d) { d.close(); if (v) then?.(v); } }; if (!d.open) d.showModal(); }
const how = () => ask(`<h2>❓ How to play</h2><ol><li>Sort the 16 words into <b>4 groups of 4</b>. The words in a group share something, like <b>kinds of fruit</b> or words that go before <b>ball</b>.</li><li>Tap four words, then <b>Submit</b>.</li><li>Watch out! Some words look right in <b>two groups</b>, but there’s only one answer.</li><li>You can make 3 mistakes. The <b>4th</b> ends the puzzle.</li><li>There’s a <b>new puzzle every day</b>, the same one for everyone.</li></ol><button class="wide play" data-v="x">👍 Got it</button>`);
function past() {
  const n = today(); if (n < 2) { ask('<h2>📅 Past puzzles</h2><p>This is the very first one! Come back tomorrow and today’s puzzle will be here.</p><button class="wide play" data-v="x">👍 OK</button>'); return; }
  const mark = (i) => { const v = Math.max(S.days[i] ?? -2, S.old[i] ?? -2); return v >= 0 ? ['d', '✓ Solved'] : v === -1 ? ['x', 'Try again'] : ['', S.past?.n === i ? 'Keep going' : 'Play']; };
  ask(`<h2>📅 Past puzzles</h2><p>Catch up any time. These don’t change your streak.${guest() ? ' Sign in to keep the ones you solve.' : ''}</p><div class="old">${Array.from({ length: Math.min(n - 1, 365) }, (_, k) => n - 1 - k).map((i) => { const [c, t] = mark(i); return `<button class="${c}" data-v="${i}">${day(i)}<br><b>${t}</b></button>`; }).join('')}</div><button class="wide" data-v="x">Close</button>`,
    (v) => { if (v === 'x') return; const i = +v; const go = () => open((S.past?.n === i && board(S.past)) || E.newGame(i)); if (S.past?.tries?.length && S.past.n !== i) ask(`<h2>Start ${day(i)}?</h2><p>You’re in the middle of ${day(S.past.n)}. That one will start over.</p><button class="wide play" data-v="k">Go back to ${day(S.past.n)}</button><button class="wide" data-v="y">Start ${day(i)}</button>`, (a) => (a === 'y' ? go() : open(board(S.past) || E.newGame(S.past.n)))); else go(); });
}
function menu() {
  P = null; const g = todays(), s = E.look(g); G = null; document.body.classList.remove('prac'); $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><div class="logo"><i class="g0"></i><i class="g1"></i><i class="g2"></i><i class="g3"></i></div><h2>Daily Fours</h2><p>16 words, 4 hidden groups.<br>A new puzzle every day!</p><p><b>${day(g.n, { weekday: 'long', month: 'long', day: 'numeric' })}</b></p>
    <button class="wide play" data-a="today">${s.over ? (s.won ? '🎉 See my result' : '👀 See the answers') : g.tries.length ? '▶️ Keep going' : '▶️ Play today’s puzzle'}</button>${s.over ? `<p style="margin:12px 0 0">Next puzzle in <b>${untilNext()}</b>.</p>${everyone(g.n)}` : ''}
    <button class="wide" data-a="old">📅 Past puzzles</button><button class="wide" data-a="how">❓ How to play</button><button class="wide learn" data-a="learn">🎓 Learn to play</button><a class="wide" href="../">🏠 All games</a></div>
    <div class="card">${guest() ? `<h3>🔥 Streaks and 🏅 medals</h3>${signUp('Sign in to save your results. They’ll be there on every phone, tablet and computer you use.')}` : `${numbers()}${cloud()}<a class="wide" href="../stats/">🏅 Medals and leaderboard</a>`}</div>`;
}
document.addEventListener('click', (e) => { const a = e.target.closest('[data-a]')?.dataset.a; ({ today: () => open(todays()), old: past, how, learn: practice, share, signin })[a]?.(); });
$('menu').onclick = () => (P ? coach.exit() : menu()); $('help').onclick = how;
// Left open overnight: show the new day
let seen = today();
document.addEventListener('visibilitychange', () => { if (document.hidden || seen === today()) return; seen = today(); if (!P && (!G || E.look(G).over || !G.tries.length)) menu(); });

// ---- 🎓 Learn to play: eight words, two groups, one trap ----
function practice() {
  coach ||= new window.JGCoach({ name: '🧩 Daily Fours', avoid: '#grid, #found, #acts', onExit: () => { P = null; menu(); } });
  const puzzle = [{ name: 'Colors', words: ['RED', 'GREEN', 'BLUE', 'ORANGE'] }, { name: 'Fruit', words: ['APPLE', 'PEAR', 'PLUM', 'GRAPE'] }];
  P = { puzzle, intro: true, nope: '', ok: (w) => !P.intro && E.groupOf(puzzle, w) === E.look(G, puzzle).found.length };
  G = { n: 0, order: ['APPLE', 'RED', 'ORANGE', 'PEAR', 'BLUE', 'PLUM', 'GRAPE', 'GREEN'], tries: [] }; sel = []; busy = false; $('start').hidden = true; document.body.classList.add('prac'); say(''); render();
}
function tip() {
  const n = st().found.length, at = { where: innerWidth < 900 ? 'bottom' : undefined };
  P.nope = n ? 'Tap the fruit.' : 'Not that one. We’re looking for four colors.';
  if (n === 2) { coach.done({ title: '🎉 You got both groups!', body: '<p>The real puzzle has <b>16 words</b> and <b>4 groups</b>. If a word fits in two places, leave it for last.</p>', buttons: [['▶️ Play for real', () => { P = null; coach.close(); open(todays()); }], ['🔁 Practice again', () => { coach.close(); practice(); }]] }); return; }
  if (P.intro) { coach.show({ ...at, step: '1/4', title: 'Find what goes together', body: '<p>These 8 words make <b>2 groups of 4</b>: colors and fruit. But one word fits in both!</p>', point: '#grid', next: () => { P.intro = false; tip(); } }); return; }
  const next = puz()[n].words.find((w) => !sel.includes(w));
  if (!next) { coach.show({ ...at, step: n ? '4/4' : '3/4', key: `s${n}`, title: 'Check your four', body: '<p>Tap <b>Submit</b>.</p>', point: '#go' }); return; }
  coach.show({ ...at, step: n ? '4/4' : '2/4', key: n + next, point: `[data-w="${next}"]`, title: n ? 'Now the fruit' : next === 'ORANGE' ? 'The tricky one' : 'Start with the colors', body: n ? '<p>Tap the last four words.</p>' : next === 'ORANGE' ? '<p><b>Orange</b> is a fruit too! But there are already four other fruits, and the colors need one more. So it goes here.</p>' : `<p>Tap <b>${next}</b>.</p>` });
}
menu();

// ---- ☁️ the account (supabase/daily_fours.sql) ----
const me = () => acct?.account.user?.id || null;
async function rpc(fn, args) { const { data, error } = await acct.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
const best = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) if (!(k in o) || o[k] < 0 || (v >= 0 && v < o[k])) o[k] = v; return o; };
const ahead = (a, b) => !!a && (!b || a.n > b.n || (a.n === b.n && a.tries.length > b.tries.length));   // the board that is further along
function show() { if (P) return; if (!$('start').hidden) menu(); else if (G && E.look(G).over) render(); }
function status(t) { sync = t; if (!P) for (const e of document.querySelectorAll('#cloud')) e.outerHTML = cloud(); }
// what the account has now. With nothing new here since, it is exactly that; otherwise the two are put together.
function take(d, clean) {
  S.days = clean ? d.days : { ...S.days, ...d.days }; S.old = clean ? d.old : best(d.old, S.old);
  const c = board(d.cur);
  if (c?.n === today() && ahead(c, cur())) { keepCur(c); if (G?.daily && !P && G.n === c.n) { G = Object.assign(c, { daily: true }); sel = []; render(); say('Caught up with your other device.'); } }
  keep(); uncountGuest(d.days);
}
async function send() {
  clearTimeout(send.t); const id = me(); if (!id || owner !== id || !S.dirty || send.busy) return; const was = S.dirty, mine = S, c = cur(), slim = (b) => b && { n: b.n, tries: b.tries };
  send.busy = true; let ok = false;
  try {
    const d = await rpc('daily_fours_save', { p: { days: S.days, old: S.old, cur: slim(c), past: slim(S.past) } });
    if (mine === S) { const clean = S.dirty === was; if (clean) S.dirty = 0; take(d, clean); } ok = true; count();
  } catch (e) { console.warn('save', e); }
  send.busy = false; if (mine !== S) return; status(ok ? '' : 'wait'); if (S.dirty) { clearTimeout(send.t); send.t = setTimeout(send, ok ? 500 : 30000); }
}
async function connect() {
  acct = await accounts() || acct; if (!acct) { await countGuest(); count(); return; } const id = me() || 'guest'; connect.at = Date.now();
  if (id !== owner) {
    const from = owner, was = S, c = cur(); owner = id; S = load(id); sync = '';
    if (from === 'guest') {   // what the guest just did comes along
      S.days = { ...was.days, ...S.days }; S.old = best(S.old, was.old); S.past ||= was.past; if (c?.n === today() && ahead(c, cur())) keepCur(c);
      write(`${KEY}guest.cur`, null); if (Object.keys(was.days).length || Object.keys(was.old).length || c?.tries.length || was.past) S.dirty++; keep(); show();
    } else if (!P) menu();    // someone else is signed in now
  }
  if (guest()) { await countGuest(); count(); return; } count();
  try {
    const d = await rpc('daily_fours_load', {}); if (me() !== id || !d) return;
    if (!S.dirty) S.past = board(d.past); take(d, !S.dirty); sync = ''; show(); send();
  } catch (e) { console.warn('load', e); if (S.dirty) status('wait'); }
}
function signin() { openSignIn('Your results, streak and medals will be saved on your account.').then((ok) => { if (ok) connect(); }); }
addEventListener('online', connect);
document.addEventListener('visibilitychange', () => { if (document.hidden) send(); else if (Date.now() - (connect.at || 0) > 60000) connect(); });
connect();
