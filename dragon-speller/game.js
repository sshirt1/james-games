// 🐉 Dragon Speller: the screens. Words and saves are in engine.js, the dragons in dragon.js, photos of lists in photo.js.
import { GRADES, PER_EGG, DRAGONS, choose, kindFor, extras, rightSoFar, answer, strength, readWords, lists, learned, due, eggs, empty, merge } from './engine.js';
import { dragon, egg, NAMES } from './dragon.js';
import { $, esc, box, toast, note, good, oops, tada, confetti, shuffle, canSay } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const save = smallSave({ game: 'dragon_speller', key: 'dragonSpeller.v1', empty, merge, changed: () => { if (!G) menu(); } });
let G = null, Q = null, coach = null;
const D = () => save.data, put = () => { D().t = Date.now(); save.put(); }, gradeWords = () => GRADES[D().g ?? 1][1];

function menu() {
  G = Q = null; clearTimeout(next.t); try { speechSynthesis.cancel(); } catch (e) { /* no voice here */ } const d = D(), n = eggs(d), L = lists(d), old = learned(d), dd = due(d, Date.now()), top = L[0], left = PER_EGG - (d.warm % PER_EGG);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div class="egg" style="display:grid;place-items:center">${n >= DRAGONS ? dragon(d.warm % DRAGONS) : egg(n, (d.warm % PER_EGG) / PER_EGG)}</div><h2>Dragon Speller</h2><p>${n >= DRAGONS ? 'You hatched every dragon!' : `Spell ${left} more word${left === 1 ? '' : 's'} to hatch this egg!`}</p>
    ${top ? `<button class="wide go" data-list="${top[0]}">▶️ ${esc(top[1].n)}</button>` : ''}<button class="wide ${top ? '' : 'go'}" data-do="grade">${top ? '🎒' : '▶️'} ${d.g == null ? 'Pick a grade' : `${GRADES[d.g][0]}${d.g ? ' grade' : ''} words`}</button>
    ${old.length >= 6 ? `<button class="wide" data-do="mix">🌀 Big Mix<br><small>${dd.length ? `${dd.length} old word${dd.length === 1 ? '' : 's'} ready to practice` : 'All the words you’ve learned'}</small></button><button class="wide" data-do="zap">⚡ Lightning Round<br><small>How many can you spell in 90 seconds?${d.zap ? ` Your best: ${d.zap}` : ''}</small></button>` : ''}
    <button class="wide" data-do="add">📷 Add a spelling list</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>${save.user() ? '<p>☁️ Words and dragons are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your words and dragons</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🎒 Pick a grade</h3><div class="gr">${GRADES.map(([g], i) => `<button data-g="${i}" class="${i === d.g ? 'on' : ''}">${g}</button>`).join('')}</div></div>
    <div class="card"><h3>🧩 Letter tiles</h3><p>For beginners: shows the letters to choose from until a word is learned. Leave it off to spell with no hints.</p><div class="two"><button class="wide${d.help ? '' : ' go'}" data-help="0">Off</button><button class="wide${d.help ? ' go' : ''}" data-help="1">On</button></div></div>
    ${L.length ? `<div class="card"><h3>📋 Spelling lists</h3>${L.map(([k, l]) => `<div class="li"><button class="wide" data-list="${k}">${esc(l.n)}<br><small>${l.w.filter((w) => strength(d, w) >= 4).length} of ${l.w.length} learned</small></button><button class="ic" data-test="${k}" aria-label="Practice test">📝</button><button class="ic" data-edit="${k}" aria-label="Change this list">✏️</button></div>`).join('')}<p>📝 is a practice test, just like at school.</p></div>` : ''}
    <div class="card"><h3>🐉 My dragons: ${Math.min(n, DRAGONS)} of ${DRAGONS}</h3><div class="den">${NAMES.map((x, i) => `<div class="${i < n ? '' : 'no'}">${dragon(i)}${i < n ? x : '?'}</div>`).join('')}</div></div>`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset, l = D().lists[x.list || x.test || x.edit];
  if (x.help) { D().help = +x.help; put(); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.g != null) { D().g = +x.g; put(); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.list) go(l.w); if (x.test) test(l.w); if (x.edit) editor(x.edit);
  if (x.do === 'grade') D().g == null ? box('<h2>🎒 What grade?</h2><p>You can change it any time.</p>', GRADES.map(([g], i) => [i ? `${g} grade` : 'Kindergarten', () => { D().g = i; put(); go(gradeWords()); }])) : go(gradeWords()); if (x.do === 'mix') { const dd = due(D(), Date.now()); go(dd.length >= 6 ? dd.slice(0, 14) : learned(D())); }
  if (x.do === 'zap') zap(); if (x.do === 'add') add(); if (x.do === 'learn') learn();
  if (x.do === 'sign' && await save.signIn('Your words and dragons will be there on any device.')) menu();
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>🔊 Listen to the word, spell it, then tap ✅. 🐢 says it slowly, twice.</p><p>🥚 Every word you spell warms the egg. Warm it up to hatch a dragon!</p><p>💪 Miss one? You see what you got right and try again, and the word comes back later.</p><p>📷 Take a photo of your school list to practice those words.</p>', [['👍 Got it', null, 'go']]);
};

// ---- adding a list ----
function add() {
  const d = box('<h2>📷 Add a spelling list</h2><p>Take a photo of the list, or type the words.</p><label class="wide go">📷 Take or pick a photo<input type="file" accept="image/*" hidden id="file"></label><p><small>The photo is read on this device. It’s never sent or saved.</small></p>', [['⌨️ Type the words', () => editor(null, [])], ['↩️ Back', null]]);
  d.querySelector('#file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; let stop = false; box('<h2>👀 Reading your list…</h2><div class="pbar"><i id="rd" style="width:5%"></i></div><p>The first time takes a little longer.</p>', [['✖️ Stop', () => { stop = true; }]]);
    try { const { readPhoto } = await import('./photo.js'), w = readWords(await readPhoto(f, (p) => { const b = $('rd'); if (b) b.style.width = p * 100 + '%'; })); if (!stop) editor(null, w, w.length ? 'Check these against your list. Fix anything that’s wrong.' : 'I couldn’t read any words. Try a brighter, straighter photo, or type them here.'); }
    catch (err) { console.warn('photo', err); if (!stop) editor(null, [], 'The photo reader didn’t work this time. You can type the words here.'); }
  };
}
function editor(id, words, msg) {
  const l = id ? D().lists[id] : null, n = l?.n || `Week of ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const keep = () => { const w = readWords($('ta').value); if (!w.length) { toast('Add at least one word.'); setTimeout(() => editor(id, words, msg)); return; } const k = id || 'l' + Date.now().toString(36); D().lists[k] = { n: $('nm').value.trim().slice(0, 30) || n, w, t: l?.t || Date.now() }; put(); menu(); toast(`📋 Saved ${w.length} words!`); if (!id) box(`<h2>📋 ${w.length} words saved</h2>`, [['▶️ Start spelling', () => go(w), 'go'], ['Later', null]]); };
  const d = box(`<h2>${id ? '✏️ Change this list' : '📋 Your words'}</h2><p>${msg || 'Put one word on each line.'}</p><input class="t" id="nm" maxlength="30" aria-label="List name"><p></p><textarea id="ta" aria-label="Words" autocapitalize="none" autocorrect="off" spellcheck="false"></textarea>`,
    [['💾 Save list', keep, 'go'], ...(id ? [['🗑️ Throw away', () => box('<h2>Throw away this list?</h2><p>Words you’ve learned stay in your Big Mix.</p>', [['🗑️ Yes', () => { D().lists[id] = { x: Date.now() }; put(); menu(); }], ['↩️ Keep it', null]])]] : []), ['↩️ Back', null]]);
  d.querySelector('#nm').value = n; d.querySelector('#ta').value = (words || l.w).join('\n');
}

// ---- an adventure ----
function go(words) { G = { mode: 'go', q: choose(D(), words).map((w) => ({ w })), n: 0, right: 0, all: words, warm0: D().warm }; G.len = G.q.length; $('start').hidden = true; window.jgUsage?.start(); ask(); }
function test(words) { G = { mode: 'test', q: shuffle(words).map((w) => ({ w })), n: 0, right: 0, all: words, wrote: [] }; G.len = G.q.length; $('start').hidden = true; window.jgUsage?.start(); ask(); }
// Say a word. Slow is a different kind of slow: a voice kept on the device (online ones often ignore speed), stretched out,
// then said a second time after a pause.
function speakWord(slow) {
  if (!Q) return; if (!canSay()) return toast('This device can’t read words aloud. Try another one.', 3000);
  try {
    const all = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)), us = all.filter((v) => /^en[-_]US/i.test(v.lang)), best = (l) => l.find((v) => /samantha|ava|allison/i.test(v.name)) || l[0], voice = slow ? best(us.filter((v) => v.localService)) || best(all.filter((v) => v.localService)) || best(us) : best(us) || best(all), w = Q.w, id = ++speakWord.n;
    const one = (rate, then) => { const u = new SpeechSynthesisUtterance(w); u.lang = 'en-US'; u.rate = rate; if (voice) u.voice = voice; if (then) u.onend = then; speechSynthesis.speak(u); speakWord.u = u; };
    speechSynthesis.cancel(); setTimeout(() => { if (id !== speakWord.n) return; one(slow ? .35 : .85, slow ? () => setTimeout(() => { if (id === speakWord.n && Q?.w === w) one(.35); }, 700) : null); }, 60);
  } catch (e) { toast('The voice didn’t work. Try again.'); }
}
speakWord.n = 0;
function top() { $('title').textContent = { go: '🐉 Dragon Speller', test: '📝 Practice test', zap: '⚡ Lightning Round', learn: '🎓 Practice' }[G.mode]; $('prog').firstElementChild.style.width = (G.mode === 'zap' ? G.left / ZAP : G.n / G.len) * 100 + '%'; $('hud').textContent = G.mode === 'go' || G.mode === 'learn' ? `🔥 ${G.streak || 0}` : G.mode === 'zap' ? `⚡ ${G.right}` : `${G.n + 1} of ${G.len}`; }
function ask() {
  const it = G.q[0]; if (!it) return end(); const w = it.w, kind = it.kind || (G.mode === 'go' ? kindFor(strength(D(), w), D().help) : 'type');
  Q = { w, kind, got: [], tries: 0, first: true, again: it.again }; if (kind !== 'type') { Q.tiles = shuffle([...w.replace(/[^a-z]/g, ''), ...(kind === 'extra' ? extras(w, 3) : [])]); Q.fill = [...w].map((c) => (/[a-z]/.test(c) ? null : c)); }
  const d = D(), n = eggs(d), pic = G.mode === 'go' || G.mode === 'learn'; $('play').className = w.length > 7 || kind === 'type' ? 'long' : '';
  $('play').innerHTML = `${pic ? `<div class="egg">${n < DRAGONS ? egg(n, (d.warm % PER_EGG) / PER_EGG) : dragon(d.warm % DRAGONS)}</div>` : ''}<div class="acts"><button id="hear" aria-label="Hear the word">🔊</button><button data-a="slow">🐢 Slow</button></div><div id="ask">${kind === 'extra' ? 'Careful: extra letters!' : 'Listen, then spell the word'}</div><div id="body"></div>`;
  body(); top(); setTimeout(() => speakWord(), 250); tips();
}
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function body() {
  if (Q.kind !== 'type') { const at = Q.fill.indexOf(null); $('body').innerHTML = `<div class="row" id="slots">${Q.fill.map((c, i) => `<span class="slot${c ? ' f' : Q.hint && i === at ? ' fix' : ''}">${c ? esc(c) : Q.hint && i === at ? Q.w[i] : ''}</span>`).join('')}</div><br><div class="row">${Q.tiles.map((c, i) => `<button class="tile${Q.got.includes(i) ? ' used' : ''}" data-i="${i}">${c}</button>`).join('')}</div>`; return; }
  // one open line that grows: nothing says how long the word is
  const marks = /['-]/.test(G.all.join('')) ? ["'", '-'] : [];
  $('body').innerHTML = `<div id="slots" class="line" aria-label="Your spelling">${Q.got.map((c, i) => `<span class="${Q.show ? 'ok' : i < (Q.keep || 0) ? 'ok' : ''}">${esc(c)}</span>`).join('')}<i></i></div>${Q.note ? `<p class="nt">${Q.note}</p>` : ''}<div class="kb">${ROWS.map((r, i) => `<div>${[...r, ...(i === 2 ? marks : [])].map((c) => `<button data-t="${c}">${c}</button>`).join('')}${i === 2 ? '<button data-t="back" aria-label="Erase">⌫</button>' : ''}</div>`).join('')}</div><div class="acts" style="justify-content:center;margin-top:10px">${G.mode === 'zap' ? '<button data-a="skip">⏭️ Skip</button>' : ''}<button class="go" data-a="check">✅ ${G.mode === 'test' ? 'Next' : 'Check'}</button></div>`;
}
function letter(c, i) {   // a letter was chosen
  if (!Q || Q.done) return;
  if (Q.kind === 'type') { if (c === 'back') Q.got.pop(); else if (Q.got.length < 20) Q.got.push(c); Q.note = ''; if (Q.keep > Q.got.length) Q.keep = Q.got.length; note(c === 'back' ? 330 : 520, .05); body(); return; }
  if (c === 'back') return; const at = Q.fill.indexOf(null); if (at < 0) return;
  if (Q.w[at] === c) { Q.fill[at] = c; if (i != null) Q.got.push(i); Q.hint = false; Q.tries = 0; note(420 + at * 45, .1); body(); if (!Q.fill.includes(null)) done(); }
  else { Q.first = false; oops(); shake(); if (++Q.tries >= 2) { Q.hint = true; body(); } }
}
const shake = () => { const e = $('slots'); e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); };
function check() {
  if (!Q || Q.done || Q.kind !== 'type') return; const got = Q.got.join(''), ok = got === Q.w; if (!got) return toast('Spell it first!');
  if (G.mode === 'test') { G.wrote.push([Q.w, got]); if (ok) G.right++; answer(D(), Q.w, ok, Date.now()); G.q.shift(); G.n++; put(); ask(); return; }
  if (G.mode === 'zap') { answer(D(), Q.w, ok, Date.now()); put(); if (ok) { G.right++; good(); zapAsk(); } else { G.missed.add(Q.w); Q.done = true; oops(); Q.note = `It’s <b>${esc(Q.w)}</b>`; body(); clearTimeout(next.t); next.t = setTimeout(zapAsk, 1500); } top(); return; }
  if (ok) return done();
  Q.first = false; Q.tries++; oops(); Q.keep = rightSoFar(Q.w, got);
  if (Q.tries >= 3) { Q.note = `It’s spelled <b>${esc(Q.w)}</b>. Look closely, then it’s your turn!`; Q.done = true; body(); clearTimeout(next.t); next.t = setTimeout(() => { if (!Q) return; Q.done = false; Q.got = []; Q.keep = 0; Q.tries = 1; Q.note = 'Now you try it.'; body(); }, 1800 + Q.w.length * 220); return; }
  Q.got = Q.got.slice(0, Q.keep); Q.note = Q.keep ? `Good start! The green letters are right. ${got.length > Q.keep ? 'Fix the rest.' : 'Keep going, there’s more.'}` : 'Not quite. Listen again!'; body(); shake(); speakWord();
}
function done() {
  Q.done = true; Q.show = true; const ok = Q.first, w = Q.w; if (Q.kind === 'type') { Q.note = ''; body(); } for (const e of document.querySelectorAll('.slot')) e.classList.add('ok');
  G.q.shift(); if (G.mode === 'go') { if (!Q.again) { answer(D(), w, ok, Date.now()); if (ok) { G.right++; G.streak = (G.streak || 0) + 1; } else { G.streak = 0; G.q.push({ w, again: true }); G.len++; } } G.n++;
    const a = eggs(D()); D().warm++; put(); const hatched = eggs(D()) > a && a < DRAGONS; $('play').querySelector('.egg')?.classList.add('warm'); good(); if (ok && G.streak % 5 === 0) toast(`🔥 ${G.streak} in a row!`); top();
    next.t = setTimeout(() => (hatched ? hatch(a) : ask()), 950); return; }
  good(); G.n++; top(); next.t = setTimeout(ask, 900);
}
function next() { /* holds the timer */ }
function hatch(i) { tada(); confetti(); box(`<h2>🎉 An egg hatched!</h2><div class="egg pop" style="display:grid;place-items:center">${dragon(i)}</div><p style="font-size:24px">Meet <b>${NAMES[i]}</b>!</p>`, [['🐉 Hello!', () => ask(), 'go']]); }
$('play').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !Q) return; const x = b.dataset;
  if (b.id === 'hear') speakWord(); if (x.a === 'slow') speakWord(true); if (x.t) letter(x.t); if (x.i != null) letter(Q.tiles[x.i], +x.i);
  if (x.a === 'check') check(); if (x.a === 'skip' && !Q.done) { G.missed.add(Q.w); zapAsk(); }
});
addEventListener('keydown', (e) => { if (!Q || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || !$('start').hidden) return; const c = e.key.toLowerCase();
  if (e.key === 'Enter') { e.preventDefault(); check(); return; } if (c === 'backspace') { e.preventDefault(); letter('back'); return; }
  if (!/^[a-z'-]$/.test(c)) return; e.preventDefault(); if (Q.kind === 'type') letter(c); else { const i = Q.tiles.findIndex((q, k) => q === c && !Q.got.includes(k)); if (i >= 0) letter(c, i); } });
$('back').onclick = () => { if (!G) return menu(); if (G.mode === 'learn') return coach.exit(); clearTimeout(next.t); clearInterval(G.t); if (G.mode === 'go') return menu(); box('<h2>Stop now?</h2>', [['☰ Yes, stop', menu], ['▶️ Keep going', () => { if (G.mode === 'zap') zapTime(); }, 'go']]); };

function end() {
  clearInterval(G.t); const g = G; Q = null; if (g.mode === 'learn') return tips(); tada();
  if (g.mode === 'test') { const bad = g.wrote.filter(([w, o]) => w !== o); if (!bad.length) confetti();
    return box(`<h2>${bad.length ? '📝 All done!' : '💯 Perfect score!'}</h2><p style="font-size:26px">${g.right} of ${g.len} right</p>${bad.length ? `<ul class="test">${bad.map(([w, o]) => `<li><b>${esc(w)}</b><br><s>${esc(o)}</s></li>`).join('')}</ul>` : ''}`, [...(bad.length ? [['🐉 Practice the ones I missed', () => go(bad.map(([w]) => w)), 'go']] : []), ['🔁 Take it again', () => test(g.all)], ['☰ Menu', menu]]); }
  const left = PER_EGG - (D().warm % PER_EGG); if (g.right === g.n) confetti();
  box(`<div style="font-size:52px">🏕️</div><h2>${g.right >= 7 ? 'Amazing spelling!' : 'Good work!'}</h2><p>You got ${g.right} word${g.right === 1 ? '' : 's'} on the first try.</p>${eggs(D()) < DRAGONS ? `<p>🥚 ${left} more to hatch the next egg.</p>` : ''}`, [['▶️ Keep going', () => go(g.all), 'go'], ['☰ Menu', menu]]);
}
// ---- ⚡ lightning round: hear it, type it, as many as you can ----
const ZAP = 90;
function zapTime() { clearInterval(G.t); G.t = setInterval(() => { if (document.hidden || document.querySelector('dialog[open]')) return; G.left -= .1; $('prog').firstElementChild.style.width = Math.max(0, G.left / ZAP) * 100 + '%'; if (G.left <= 0) zapEnd(); }, 100); }
function zap() { const w = learned(D()); G = { mode: 'zap', all: w.length >= 6 ? w : gradeWords(), right: 0, n: 0, len: 1, left: ZAP, missed: new Set(), bag: [], q: [] }; $('start').hidden = true; window.jgUsage?.start(); zapAsk(); zapTime(); }
function zapAsk() { if (G?.mode !== 'zap' || G.left <= 0) return; clearTimeout(next.t); if (!G.bag.length) G.bag = shuffle(G.all); G.q = [{ w: G.bag.pop() }]; ask(); }
function zapEnd() { clearInterval(G.t); clearTimeout(next.t); const g = G, d = D(), a = eggs(d), rec = g.right > d.zap; Q = null; d.zap = Math.max(d.zap, g.right); d.warm += Math.min(8, g.right); put(); tada(); const hat = eggs(d) > a && a < DRAGONS; if (hat || rec) confetti();
  box(`<div style="font-size:52px">⚡</div><h2>${g.right} word${g.right === 1 ? '' : 's'} spelled!</h2><p>${rec ? '🏆 Your best yet!' : `Your best: ${d.zap}`}</p>${hat ? `<div class="egg" style="display:grid;place-items:center">${dragon(a)}</div><p><b>${NAMES[a]}</b> hatched!</p>` : ''}`, [['🔁 Again', zap, 'go'], ...(g.missed.size ? [[`🐉 Practice ${g.missed.size} I missed`, () => go([...g.missed])]] : []), ['☰ Menu', menu]]); }
// ---- 🎓 learn to play ----
function learn() { coach ||= new window.JGCoach({ name: '🐉 Dragon Speller', avoid: '#body, #hear', onExit: () => { clearTimeout(next.t); coach.close(); menu(); } }); G = { mode: 'learn', q: [{ w: 'cat' }], n: 0, len: 1, all: ['cat'] }; $('start').hidden = true; ask(); }
function tips() {
  if (G?.mode !== 'learn') return;
  if (!G.q.length && !Q) return coach.done({ title: '🎉 You’re ready!', body: '<p>Spell words to warm the egg and hatch your first dragon.</p>', buttons: [['▶️ Play for real', () => { coach.close(); menu(); $('start').querySelector('[data-list], [data-do="grade"]').click(); }], ['🔁 Practice again', learn]] });
  coach.show({ key: 'a', title: '👂 Listen, then spell', body: '<p>Tap 🔊 to hear the word. This one is <b>cat</b>. Type it, then tap ✅ <b>Check</b>.</p>', point: '#hear' });
}
if (canSay()) speechSynthesis.getVoices();
menu();
