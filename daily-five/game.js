// 🖐️ Daily Five: the screens. The rules are in engine.js, the words in words.js, the challenges in duel.js, the account saves in
// supabase/daily_five.sql.
import * as E from './engine.js';
import { dayCounts, countsText, plain } from './day.js';
import { accounts, openSignIn } from '../pinochle/js/cloudlogin.js';
import { Duels } from './duel.js';
const $ = (id) => document.getElementById(id), KEY = 'dailyFive.v1.';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// S.days: { word number: guesses, 7 for a miss }. S.dirty: not on the account yet. Everything belongs on the account; the device
// keeps a working copy per account, so a dropped connection loses nothing. A guest's device keeps only the boards being played.
let owner = read('pinochle.account')?.id || 'guest', acct = null, sync = '', S = load(owner);
// G: the word on the screen. { mode: 'daily' | 'free' | 'duel' | 'learn', n: day, w: the answer, tries, … }
let G = null, typed = '', coach = null, C = null, cmp = null;
function load(o) { const x = { days: {}, dirty: 0, ...(o === 'guest' ? {} : read(KEY + o)) }, c = board(read(`${KEY + o}.cur`)); if (o === 'guest' && c?.n === E.dayNumber()) { const k = E.look(c.tries, c.w); if (k.over) x.days[c.n] = k.n; } return x; }
function board(b) { if (!b || !Number.isInteger(b.n) || b.n < 1) return null; const w = E.answer(b.n); return E.goodTries(b.tries, w) ? { mode: 'daily', n: b.n, w, tries: [...b.tries] } : null; }
const today = () => E.dayNumber(), guest = () => owner === 'guest', me = () => acct?.account.user?.id || null;
const cur = () => board(read(`${KEY + owner}.cur`));
const keepCur = (g) => { const s = E.look(g.tries, g.w); write(`${KEY + owner}.cur`, { n: g.n, tries: g.tries, over: s.over, v: s.over ? s.n : null }); };
const keep = () => { if (!guest()) write(KEY + owner, S); };
const todays = () => { const c = cur(), n = today(); return c?.n === n ? c : { mode: 'daily', n, w: E.answer(n), tries: [] }; };
const day = (n, o) => E.dateOf(n).toLocaleDateString('en-US', o);
const FREE = () => `${KEY + owner}.free`;
// 📏 Free play's rules (E.RULES), on this device. A word keeps the rules it started with.
const RULES = `${KEY}rules`, myRules = () => E.rules(read(RULES));
function free() { const f = read(FREE()), o = E.rules(f?.o); return f && E.ANSWERS.includes(f.w) && E.goodTries(f.tries, f.w, o) && !E.look(f.tries, f.w, o).over ? { mode: 'free', w: f.w, tries: f.tries, o } : { mode: 'free', w: E.pick()[0], tries: [], o: myRules() }; }
const icons = (o) => Object.keys(E.RULES).filter((k) => o?.[k]).map((k) => E.RULES[k][0]).join('');
export const rulesText = (o) => Object.keys(E.RULES).filter((k) => o?.[k]).map((k) => E.RULES[k].join(' ')).join(' · ');

// ---- playing
function say(t) { $('msg').textContent = t; }
function open(g) {
  G = g; typed = ''; $('start').hidden = true; document.body.classList.toggle('prac', g.mode === 'learn'); const s = E.look(g.tries, g.w, g.o);
  say(s.over ? '' : g.tries.length ? 'Welcome back! Keep going.' : g.o?.s ? '🔒 Every guess has to fit what you know.' : 'Guess the secret 5-letter word.');
  if (!g.tries.length && (g.mode === 'daily' || g.mode === 'free')) window.jgUsage?.start('solo');
  render(); scrollTo(0, 0);
}
function render(fresh = false) {
  const s = E.look(G.tries, G.w, G.o), left = E.TRIES - G.tries.length;
  title();
  const cell = (ch, m, i) => `<span class="c ${m == null ? (ch ? 'on' : '') : `m${m}`}" style="--i:${i}">${ch}</span>`;
  $('grid').innerHTML = Array.from({ length: E.TRIES }, (_, r) => {
    const t = G.tries[r]; if (t) return `<div class="r${fresh && r === G.tries.length - 1 ? ' new' : ''}">${E.marks(t, G.w).map((m, i) => cell(t[i], m, i)).join('')}</div>`;
    const w = r === G.tries.length && !s.over ? typed : ''; return `<div class="r${r === G.tries.length ? ' now' : ''}">${[0, 1, 2, 3, 4].map((i) => cell(w[i] || '', null, i)).join('')}</div>`;
  }).join('');
  $('grid').setAttribute('aria-label', `${G.tries.length} of ${E.TRIES} guesses used. ${left} left.`);
  const hold = fresh ? 1150 : 0, end = s.over && !['learn', 'duel'].includes(G.mode);
  clearTimeout(render.t); const rest = () => { keys(); $('keys').hidden = s.over; $('msg').hidden = end; $('end').hidden = !end; if (end) ending(s); };
  if (fresh) render.t = setTimeout(rest, hold); else rest();
}
function title() { if (G) $('title').textContent = { daily: `Daily Five #${G.n}`, free: `♾️ Free play${icons(G.o) ? ` ${icons(G.o)}` : ''}`, learn: '🎓 Practice', duel: G.title }[G.mode]; }
function keys() {
  const k = E.known(G.tries, G.w), names = ['not in the word', 'in the word, wrong spot', 'right spot'];
  $('keys').innerHTML = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((r, i) => `<div class="kr">${i === 2 ? '<button class="big" data-k="go" aria-label="Enter">Enter</button>' : ''}${[...r].map((c) => `<button data-k="${c}" class="${c in k ? `m${k[c]}` : ''}" aria-label="${c}${c in k ? `, ${names[k[c]]}` : ''}">${c}</button>`).join('')}${i === 2 ? '<button class="big" data-k="back" aria-label="Delete">⌫</button>' : ''}</div>`).join('');
}
let busy = false;
function press(k) {
  if (!G || busy || !$('start').hidden || $('dlg').open || E.look(G.tries, G.w, G.o).over) return;
  if (G.mode === 'learn' && !lesson.ok(k)) return;
  if (k === 'back') typed = typed.slice(0, -1); else if (k === 'go') { enter(); return; } else if (typed.length < E.LEN) typed += k; else return;
  const row = $('grid').querySelector('.now'); if (row) [...row.children].forEach((c, i) => { c.textContent = typed[i] || ''; c.className = `c ${typed[i] ? 'on' : ''}`; });
  if (G.mode === 'learn') lesson.tip();
}
function shake(t) { say(t); const r = $('grid').querySelector('.now'); r?.classList.remove('no'); void r?.offsetWidth; r?.classList.add('no'); }
function enter() {
  if (typed.length < E.LEN) { shake('That needs 5 letters.'); return; }
  if (!E.isWord(typed)) { shake('Not in our word list. Try another!'); return; }
  if (G.tries.includes(typed)) { shake('You already tried that one.'); return; }
  if (G.o?.s && !E.fits(typed, G.tries, G.w)) { shake(`🔒 ${E.why(typed, G.tries, G.w)}`); return; }
  G.tries.push(typed); typed = ''; const g = G, s = E.look(G.tries, G.w, G.o), left = E.TRIES - G.tries.length;
  if (G.mode === 'daily') { keepCur(G); if (s.over) S.days[G.n] ??= s.n; if (!guest()) { S.dirty++; keep(); clearTimeout(send.t); send.t = setTimeout(send, s.over ? 0 : 3000); } else if (s.over) countGuest().then(count); }
  if (G.mode === 'free') write(FREE(), s.over ? null : { w: G.w, tries: G.tries, o: G.o });
  if (G.mode === 'duel') G.guess(G.tries, s);
  busy = true; render(true); say(s.near ? `🎯 Close enough! It counts. The word was ${G.w.toUpperCase()}.` : '');
  setTimeout(() => { busy = false; if (G !== g) return; if (!s.over) say(left === 1 ? 'Last guess! You can do it.' : `${left} guesses left`); if (G.mode === 'learn') lesson.tip(); if (G.mode === 'duel' && s.over) G.done(s); }, 1200);
}
$('keys').addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) press(k); });
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,dialog')) return;
  if (e.key === 'Enter') { if (e.target.closest?.('button,a') && !e.target.closest('#keys')) return; e.preventDefault(); press('go'); } else if (e.key === 'Backspace') press('back'); else if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
});

// ---- after a word
const everyone = (n) => (C?.n === n && C.played ? `<p id="everyone"><b>${countsText(C)}</b></p>` : '<p id="everyone" hidden></p>');
async function count() {
  const n = today(); if (count.busy) { count.more = true; return; } count.busy = true; count.more = false;
  try { C = { n, ...await dayCounts(n, me() ? acct.sb : null) }; for (const e of document.querySelectorAll('#everyone')) e.outerHTML = everyone(n); } catch (e) { /* offline: no numbers */ }
  count.busy = false; if (count.more) count();
}
// A guest's result counts there too, once a day per browser: only the day, the guesses and a one-time random number are sent, and
// it's taken back when the day's result turns up on an account, which is counted by itself.
const TICKET = `${KEY}guest.count`, ticket = () => read(TICKET);
const playedHere = (n) => { try { return Object.keys(localStorage).some((k) => k.startsWith(KEY) && read(k)?.days?.[n] != null); } catch (e) { return true; } };
async function countGuest() {
  if (!guest() || countGuest.busy) return; const c = cur(), s = c && E.look(c.tries, c.w); let k = ticket();
  if (s?.over && c.n === today() && k?.n !== c.n && !playedHere(c.n)) { k = { n: c.n, v: s.n, id: [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('') }; write(TICKET, k); }
  if (!k || k.sent || k.gone || ticket()?.id !== k.id) return;
  countGuest.busy = true;
  try { await plain('daily_five_guest', { p_id: k.id, p_n: k.n, p_v: k.v }); if (ticket()?.id === k.id) write(TICKET, { ...ticket(), sent: true }); } catch (e) { /* offline: next time */ }
  countGuest.busy = false;
}
async function uncountGuest(days) {
  const k = ticket(); if (!k || k.gone || days?.[k.n] == null) return;
  try { await plain('daily_five_guest_undo', { p_id: k.id }); write(TICKET, { ...k, gone: true }); count(); } catch (e) { /* offline: next time */ }
}
function untilNext() { const n = new Date(), m = Math.ceil((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 6e4); return m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; }
const signUp = (why) => `<p style="margin:12px 0 0">${why}</p><button class="wide learn" data-a="signin">🔑 Sign in or make an account</button>`;
const cloud = () => { const nm = acct?.account.user?.name || read('pinochle.account')?.name; return `<p id="cloud" role="status">${sync === 'wait' ? '⏳ Not on your account yet. It will save when you’re back online.' : S.dirty ? '⏳ Saving to your account…' : `☁️ Saved on ${nm ? `${esc(nm)}’s` : 'your'} account`}</p>`; };
const numbers = () => { const k = E.stats(S.days, today()); return `<div class="nums"><div><b>${k.avg == null ? '–' : k.avg.toFixed(1)}</b>average guesses</div><div><b>🔥 ${k.now}</b>day streak</div><div><b>${k.won} of ${k.games}</b>solved</div></div>`; };
function bars(v) { const k = E.stats(S.days, today()), max = Math.max(1, ...k.spread); return `<div class="bars" role="img" aria-label="How many guesses your daily words took">${k.spread.map((x, i) => `<div class="${v === i + 1 ? 'me' : ''}"><span>${i + 1 < E.MISS ? i + 1 : '✖️'}</span><i style="--w:${Math.max(8, Math.round(100 * x / max))}%">${x}</i></div>`).join('')}</div>`; }
const PRAISE = ['🤯 In one?!', '🤩 Amazing!', '🌟 Fantastic!', '🎉 Great job!', '👏 Nicely done!', '😅 Phew! You got it!'];
function ending(s) {
  const d = G.mode === 'daily';
  const last = G.tries[G.tries.length - 1];
  $('end').innerHTML = `<h2>${s.near ? '🎯 Close enough!' : s.won ? PRAISE[s.n - 1] : 'Good try!'}</h2><p>${s.near ? `<b>${last.toUpperCase()}</b> counts, in <b>${s.n}</b> guess${s.n > 1 ? 'es' : ''}! It could have been the word. The word was` : s.won ? `You found it in <b>${s.n}</b> guess${s.n > 1 ? 'es' : ''}.` : 'The word was'}</p><p><span class="ans">${G.w}</span></p>
    ${d ? `${G.n === today() ? everyone(G.n) : ''}${guest() ? '' : numbers() + bars(S.days[G.n]) + cloud()}<button class="wide play" data-a="share">📤 Share my result</button><p style="margin:12px 0 0">Sharing never gives away the word.<br>Next word in <b>${untilNext()}</b>.</p>
      ${guest() ? signUp('Playing as a guest, so this isn’t saved. Sign in to keep it, see your average and earn medals!') : '<button class="wide" data-a="compare">📊 Compare with friends</button>'}<button class="wide" data-a="free">♾️ Play more words</button>`
    : '<button class="wide play" data-a="another">▶️ Another word</button>'}<button class="wide" data-a="menu">☰ Daily Five menu</button><a class="wide" href="../">🏠 All games</a>`;
}
async function share() {
  const text = E.shareText(G.n, G.tries, G.w, guest() ? 0 : E.stats(S.days, today()).now, new URL('./', location.href).href.split('?')[0]);
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); ask('<h2>📋 Copied!</h2><p>Paste it in a message to your friends.</p><button class="wide play" data-v="x">👍 OK</button>'); }
  catch (e) { ask('<h2>📤 Copy this</h2><textarea readonly rows="8" style="width:100%;font:inherit"></textarea><button class="wide play" data-v="x">👍 Done</button>'); const t = $('dlg').querySelector('textarea'); t.value = text; t.select(); }
}
function ask(html, then) { const d = $('dlg'); d.innerHTML = html; d.onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v || e.target === d) { d.close(); if (v) then?.(v); } }; if (!d.open) d.showModal(); }
// 📏 Free play's two rules, switched on and off here
function rulesDlg() {
  const o = myRules(), f = read(FREE()), row = (k, t) => `<button class="row tog" data-v="${k}" aria-pressed="${o[k]}"><span class="av">${E.RULES[k][0]}</span><span>${E.RULES[k][1]}<small>${t}</small></span><b>${o[k] ? '✅ On' : '⬜ Off'}</b></button>`;
  ask(`<h2>📏 Free play rules</h2>${row('s', 'Every guess has to fit what you know.')}${row('c', 'One letter off counts, if your word could still have been the answer.')}${f?.tries?.length ? '<p style="margin:12px 0 0">These start with your next free play word.</p>' : ''}<button class="wide play" data-v="x">👍 Done</button>`,
    (v) => { if (v in E.RULES) { write(RULES, { ...o, [v]: !o[v] }); if (!G) menu(); rulesDlg(); } });
}
const how = () => ask(`<h2>❓ How to play</h2><p>Find the secret <b>5-letter word</b> in <b>6 guesses</b>. After each guess, the letters show how close you are:</p><ul><li><span class="c m2">a</span><span><b>Purple circle:</b> right letter, right spot.</span></li><li><span class="c m1">b</span><span><b>Orange square:</b> it’s in the word, but in another spot.</span></li><li><span class="c m0">c</span><span><b>Gray:</b> it’s not in the word (or not again).</span></li></ul><p>There’s a <b>new daily word at midnight</b>, the same one for everyone. Your average counts daily words only, and a word you miss counts as ${E.MISS}.</p><p>In <b>free play</b> and <b>challenges</b> you can turn on two extra rules (in a challenge, the one who sends it picks):</p><ul><li><span class="c m1">🔒</span><span><b>Possible words only:</b> every guess has to fit what you know. No gray letters, purple ones stay put, and orange ones go somewhere new.</span></li><li><span class="c m2">🎯</span><span><b>Close counts:</b> one letter off counts as solved, if your word could still have been the answer.</span></li></ul><button class="wide play" data-v="x">👍 Got it</button>`);
// 📊 averages: me and my friends, ranked after 10 daily words
async function compare() {
  ask('<h2>📊 Average guesses</h2><p>⏳ One moment…</p><button class="wide" data-v="x">Close</button>');
  try { await send(); cmp = await rpc('daily_five_compare', {}); } catch (e) { $('dlg').querySelector('p').textContent = 'Couldn’t get the averages. Check your internet and try again.'; return; }
  if (!$('dlg').open) return;
  const P = cmp?.people || [], on = P.filter((p) => p.games >= E.RANKED), off = P.filter((p) => p.games < E.RANKED), k = E.stats(S.days, today());
  const row = (p, i) => `<div class="row ${p.id === me() ? 'hot' : ''}"><b>${i == null ? '·' : ['🥇', '🥈', '🥉'][i] || i + 1}</b><span>${p.id === me() ? 'You' : esc(p.name)}<small>${i == null ? `${p.games} of ${E.RANKED} words` : `${p.games} words`}</small></span><b>${(+p.avg).toFixed(2)}</b></div>`;
  ask(`<h2>📊 Average guesses</h2><p>Lower is better! Daily words only, and a miss counts as ${E.MISS}.</p>${on.map(row).join('')}${off.length ? `<p style="margin:14px 0 0"><b>Not ranked yet</b> (needs ${E.RANKED} daily words)</p>${off.map((p) => row(p)).join('')}` : ''}${P.length ? '' : '<p>Finish a daily word to get your first number.</p>'}
    ${cmp?.site ? `<p style="margin:14px 0 0">👥 Everyone on James Games: <b>${(+cmp.site).toFixed(2)}</b>${k.avg == null ? '' : ` · You: <b>${k.avg.toFixed(2)}</b>`}</p>` : ''}${P.length < 2 ? '<a class="wide" href="../#friends">👥 Add friends to compare</a>' : ''}<button class="wide play" data-v="x">👍 Done</button>`);
}

// ---- the start screen
export function screen(html) { G = null; document.body.classList.remove('prac'); $('start').hidden = false; $('start').innerHTML = html; }
function menu() {
  duels.shut(); const g = todays(), s = E.look(g.tries, g.w), y = $('start').hidden ? 0 : $('start').scrollTop, f = read(FREE());
  screen(`<div class="card top"><div class="logo" aria-hidden="true">${[...'daily'].map((c, i) => `<span class="c m${[2, 0, 1, 2, 1][i]}">${c}</span>`).join('')}</div><h2>Daily Five</h2><p>Find the secret word in 6 guesses!</p><p><b>${day(g.n, { weekday: 'long', month: 'long', day: 'numeric' })}</b></p>
    <button class="wide play" data-a="today">${s.over ? '👀 See my result' : g.tries.length ? '▶️ Keep going' : '▶️ Play today’s word'}</button>${s.over ? `<p style="margin:12px 0 0">Next word in <b>${untilNext()}</b>.</p>${everyone(g.n)}` : ''}
    <button class="wide" data-a="free">♾️ ${f?.tries?.length ? 'Finish my free play word' : 'Free play'}</button><button class="rl" data-a="rules">📏 Free play rules: <b>${rulesText(myRules()) || 'normal'}</b></button><button class="wide" data-a="how">❓ How to play</button><button class="wide learn" data-a="learn">🎓 Learn to play</button><a class="wide" href="../">🏠 All games</a></div>
    <div class="card" id="duels">${duels.card()}</div>
    <div class="card">${guest() ? `<h3>📊 Averages, streaks and medals</h3>${signUp('Sign in to save your daily results. They’ll be there on every phone, tablet and computer you use.')}` : `<h3>📊 My daily words</h3>${numbers()}${E.stats(S.days, today()).games ? bars(S.days[today()]) : ''}${cloud()}<button class="wide" data-a="compare">📊 Compare with friends</button><a class="wide" href="../stats/">🏅 Medals and leaderboard</a>`}</div>`);
  $('start').scrollTop = y;
}
const duels = new Duels({ screen, menu, open, title, signIn: signin, me, client: () => acct, inMenu: () => !G && !!$('duels') });
document.addEventListener('click', (e) => { const a = e.target.closest('[data-a]')?.dataset.a; ({ today: () => open(todays()), free: () => open(free()), another: () => open(free()), how, learn: practice, share, signin: () => signin(), compare, menu, rules: rulesDlg })[a]?.(); });
$('menu').onclick = () => { if (G?.mode === 'learn') coach.exit(); else if (G?.mode === 'duel') duels.back(); else menu(); }; $('help').onclick = how;
// Left open overnight: show the new day
let seen = today();
document.addEventListener('visibilitychange', () => { if (document.hidden || seen === today()) return; seen = today(); if ((!G && $('duels')) || (G?.mode === 'daily' && (E.look(G.tries, G.w).over || !G.tries.length))) menu(); });

// ---- 🎓 Learn to play: TRAIN, GIANT, PLANT
const lesson = {
  words: ['train', 'giant', 'plant'], read: false,
  next() { const w = this.words[G.tries.length]; return !w ? null : typed.length < 5 ? w[typed.length] : 'go'; },
  ok(k) { return this.read && k === this.next(); },
  tip() {
    const n = G.tries.length, at = { where: innerWidth < 900 ? 'top' : undefined }, go = (title, body) => coach.show({ ...at, title, body, key: `r${n}`, point: '#grid', next: () => { this.read = true; this.tip(); } });
    if (n === 3) { coach.done({ title: '🎉 You found it!', body: '<p>In the real game you pick every word yourself. A good first guess has lots of common letters.</p>', buttons: [['▶️ Play for real', () => { coach.close(); open(todays()); }], ['🔁 Practice again', () => { coach.close(); practice(); }]] }); return; }
    if (typed.length === 5) this.last = n;
    if (n !== this.at) { this.at = n; this.read = false; }
    if (!this.read) {
      if (n === 0) go('Find the secret word', '<p>It has <b>5 letters</b>, and you get <b>6 guesses</b>. Any word is fine to start.</p>');
      if (n === 1) go('Look at the colors', '<p><b>A</b> is purple: it’s in the <b>right spot</b>! <b>T</b> and <b>N</b> are orange: they’re in the word, but <b>somewhere else</b>. <b>R</b> and <b>I</b> are gray: not in the word.</p>');
      if (n === 2) go('So close!', '<p>_ _ <b>A N T</b>! Now find two letters for the front that aren’t gray.</p>');
      return;
    }
    const k = this.next(); coach.show({ ...at, key: n + k + typed.length, point: `#keys [data-k="${k}"]`, title: `Type ${this.words[n].toUpperCase()}`, body: k === 'go' ? '<p>Now tap <b>Enter</b>.</p>' : `<p>Tap <b>${k.toUpperCase()}</b>.</p>` });
  },
};
function practice() {
  coach ||= new window.JGCoach({ name: '🖐️ Daily Five', avoid: '#grid, #keys', onExit: menu });
  lesson.at = -1; open({ mode: 'learn', w: 'plant', tries: [] }); say(''); lesson.tip();
}

// ---- ☁️ the account (supabase/daily_five.sql)
async function rpc(fn, args) { const { data, error } = await acct.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
const ahead = (a, b) => !!a && (!b || a.n > b.n || (a.n === b.n && a.tries.length > b.tries.length));
function show() { if (!G && $('duels')) menu(); else if (G?.mode === 'daily' && !busy && E.look(G.tries, G.w).over) render(); }
function status(t) { sync = t; for (const e of document.querySelectorAll('#cloud')) e.outerHTML = cloud(); }
function take(d, clean) {
  S.days = clean ? d.days : { ...S.days, ...d.days }; const c = board(d.cur);
  if (c?.n === today() && ahead(c, cur())) { keepCur(c); if (G?.mode === 'daily' && G.n === c.n && !busy) { G = c; typed = ''; render(); say('Caught up with your other device.'); } }
  keep(); uncountGuest(d.days);
}
async function send() {
  clearTimeout(send.t); const id = me(); if (!id || owner !== id || !S.dirty || send.busy) return; const was = S.dirty, mine = S, c = cur();
  send.busy = true; let ok = false;
  try { const d = await rpc('daily_five_save', { p: { days: S.days, cur: c && { n: c.n, tries: c.tries } } }); if (mine === S) { const clean = S.dirty === was; if (clean) S.dirty = 0; take(d, clean); } ok = true; count(); } catch (e) { console.warn('save', e); }
  send.busy = false; if (mine !== S) return; status(ok ? '' : 'wait'); if (S.dirty) { clearTimeout(send.t); send.t = setTimeout(send, ok ? 500 : 30000); }
}
async function connect() {
  acct = await accounts() || acct; if (!acct) { await countGuest(); count(); return; } const id = me() || 'guest'; connect.at = Date.now();
  if (id !== owner) {
    const from = owner, was = S, c = cur(), f = read(FREE()); owner = id; S = load(id); sync = '';
    if (from === 'guest') {   // what the guest just did comes along
      S.days = { ...was.days, ...S.days }; if (c?.n === today() && ahead(c, cur())) keepCur(c); if (f && !read(FREE())) write(FREE(), f);
      write(`${KEY}guest.cur`, null); write(`${KEY}guest.free`, null); if (Object.keys(was.days).length || c?.tries.length) S.dirty++; keep(); show();
    } else if (!G || G.mode !== 'learn') menu();    // someone else is signed in now
  }
  if (guest()) { await countGuest(); count(); duels.link(); return; } count(); duels.start();
  try { const d = await rpc('daily_five_load', {}); if (me() !== id || !d) return; take(d, !S.dirty); sync = ''; show(); send(); } catch (e) { console.warn('load', e); if (S.dirty) status('wait'); }
}
async function signin(why = 'Your results, streak and average will be saved on your account.') { const ok = await openSignIn(why); if (ok) await connect(); return ok; }
menu();
addEventListener('online', connect);
document.addEventListener('visibilitychange', () => { if (document.hidden) send(); else if (Date.now() - (connect.at || 0) > 60000) connect(); });
connect();
