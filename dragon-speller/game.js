// 🐉 Dragon Speller: the screens. Words and saves are in engine.js, the dragons in dragon.js, photos of lists in photo.js.
import { GRADES, PER_EGG, DRAGONS, choose, kindFor, wrongs, extras, gapsOf, answer, strength, readWords, lists, learned, due, eggs, empty, merge } from './engine.js';
import { dragon, egg, NAMES } from './dragon.js';
import { $, esc, box, toast, note, good, oops, tada, confetti, shuffle, say, canSay } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const save = smallSave({ game: 'dragon_speller', key: 'dragonSpeller.v1', empty, merge, changed: () => { if (!G) menu(); } });
let G = null, Q = null, coach = null;
const D = () => save.data, put = () => { D().t = Date.now(); save.put(); }, gradeWords = () => GRADES[D().g][1];

function menu() {
  G = Q = null; clearTimeout(next.t); const d = D(), n = eggs(d), L = lists(d), old = learned(d), dd = due(d, Date.now()), top = L[0], left = PER_EGG - (d.warm % PER_EGG);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div class="egg" style="display:grid;place-items:center">${n >= DRAGONS ? dragon(d.warm % DRAGONS) : egg(n, (d.warm % PER_EGG) / PER_EGG)}</div><h2>Dragon Speller</h2><p>${n >= DRAGONS ? 'You hatched every dragon!' : `Spell ${left} more word${left === 1 ? '' : 's'} to hatch this egg!`}</p>
    ${top ? `<button class="wide go" data-list="${top[0]}">▶️ ${esc(top[1].n)}</button>` : ''}<button class="wide ${top ? '' : 'go'}" data-do="grade">${top ? '🎒' : '▶️'} ${GRADES[d.g][0]}${d.g ? ' grade' : ''} words</button>
    ${old.length >= 6 ? `<button class="wide" data-do="mix">🌀 Big Mix<br><small>${dd.length ? `${dd.length} old word${dd.length === 1 ? '' : 's'} ready to practice` : 'All the words you’ve learned'}</small></button><button class="wide" data-do="zap">⚡ Lightning Round<br><small>60 seconds: tap the right spelling!</small></button>` : ''}
    <button class="wide" data-do="add">📷 Add a spelling list</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>${save.user() ? '<p>☁️ Words and dragons are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your words and dragons</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🎒 Pick a grade</h3><div class="gr">${GRADES.map(([g], i) => `<button data-g="${i}" class="${i === d.g ? 'on' : ''}">${g}</button>`).join('')}</div></div>
    ${L.length ? `<div class="card"><h3>📋 Spelling lists</h3>${L.map(([k, l]) => `<div class="li"><button class="wide" data-list="${k}">${esc(l.n)}<br><small>${l.w.filter((w) => strength(d, w) >= 4).length} of ${l.w.length} learned</small></button><button class="ic" data-test="${k}" aria-label="Practice test">📝</button><button class="ic" data-edit="${k}" aria-label="Change this list">✏️</button></div>`).join('')}<p>📝 is a practice test, just like at school.</p></div>` : ''}
    <div class="card"><h3>🐉 My dragons: ${Math.min(n, DRAGONS)} of ${DRAGONS}</h3><div class="den">${NAMES.map((x, i) => `<div class="${i < n ? '' : 'no'}">${dragon(i)}${i < n ? x : '?'}</div>`).join('')}</div></div>`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset, l = D().lists[x.list || x.test || x.edit];
  if (x.g != null) { D().g = +x.g; put(); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.list) go(l.w); if (x.test) test(l.w); if (x.edit) editor(x.edit);
  if (x.do === 'grade') go(gradeWords()); if (x.do === 'mix') { const dd = due(D(), Date.now()); go(dd.length >= 6 ? dd.slice(0, 14) : learned(D())); }
  if (x.do === 'zap') zap(); if (x.do === 'add') add(); if (x.do === 'learn') learn();
  if (x.do === 'sign' && await save.signIn('Your words and dragons will be there on any device.')) menu();
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>🔊 Listen to the word, then spell it.</p><p>🥚 Every word you spell warms the egg. Warm it up to hatch a dragon!</p><p>💪 Words get trickier as you learn them. Miss one? You get another try.</p><p>📷 Take a photo of your school list to practice those words.</p>', [['👍 Got it', null, 'go']]);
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
const speakWord = (slow) => { if (Q && !say(Q.w, slow ? .5 : .8)) toast(`This device can’t talk. The word is “${Q.w}”.`, 2500); };
function top() { $('title').textContent = { go: '🐉 Dragon Speller', test: '📝 Practice test', zap: '⚡ Lightning Round', learn: '🎓 Practice' }[G.mode]; $('prog').firstElementChild.style.width = (G.mode === 'zap' ? G.left / 60 : G.n / G.len) * 100 + '%'; $('hud').textContent = G.mode === 'go' || G.mode === 'learn' ? `🔥 ${G.streak || 0}` : G.mode === 'zap' ? `⚡ ${G.right}` : `${G.n + 1} of ${G.len}`; }
function ask() {
  const it = G.q[0]; if (!it) return end(); const w = it.w, s = strength(D(), w); let kind = G.mode === 'test' ? 'type' : G.mode === 'learn' ? it.kind : it.again ? 'tiles' : kindFor(s, w);
  Q = { w, kind, got: [], miss: 0, first: true, again: it.again }; const long = w.length > 7;
  if (kind === 'spot') Q.opts = shuffle([w, ...wrongs(w, 2)]); if (kind === 'gaps') { Q.gaps = gapsOf(w); Q.tiles = shuffle([...Q.gaps.map((i) => w[i]), ...extras(w, 2)]); }
  if (kind === 'peek' || kind === 'tiles') Q.tiles = shuffle([...w]); if (kind === 'extra') Q.tiles = shuffle([...w, ...extras(w, 3)]);
  Q.fill = [...w].map((c, i) => (Q.gaps && !Q.gaps.includes(i) ? c : /[a-z]/.test(c) ? null : c)); if (Q.tiles) Q.tiles = Q.tiles.filter((c) => /[a-z]/.test(c));
  const d = D(), n = eggs(d), title = { peek: 'Look, then spell it', tiles: 'Spell the word', extra: 'Careful: extra letters!', gaps: 'Fill in the missing letters', spot: 'Which one is right?', type: G.mode === 'test' ? 'Spell the word' : 'Spell it all by yourself!' }[kind];
  $('play').className = long ? 'long' : ''; $('play').innerHTML = `${G.mode === 'go' || G.mode === 'learn' ? `<div class="egg">${n < DRAGONS ? egg(n, (d.warm % PER_EGG) / PER_EGG) : dragon(d.warm % DRAGONS)}</div>` : ''}<div id="ask">${title}</div><div class="acts"><button id="hear" aria-label="Hear the word">🔊</button><button data-a="slow">🐢 Slow</button></div><div id="body"></div>`;
  body(); top(); setTimeout(() => speakWord(), 250); if (kind === 'peek') { Q.peek = true; body(); clearTimeout(ask.t); ask.t = setTimeout(() => { if (Q?.peek) { Q.peek = false; body(); tips(); } }, 1900 + w.length * 260); } tips();
}
function body() {
  const { w, kind } = Q; if (Q.peek) { $('body').innerHTML = `<div class="big">${esc(w)}</div>`; return; }
  if (kind === 'spot') { $('body').innerHTML = `<div class="row">${Q.opts.map((o) => `<button class="opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`; return; }
  const type = kind === 'type', at = Q.fill.indexOf(null), slots = type && G.mode === 'test' ? [...Q.got, null] : Q.fill;
  $('body').innerHTML = `<div class="row" id="slots">${slots.map((c, i) => `<span class="slot${c ? ' f' : ''}${!c && i === at && Q.hint ? ' fix' : ''}">${c ? esc(c) : Q.hint && i === at ? w[i] : ''}</span>`).join('')}</div><br>${type ? `<div class="kb">${['qwertyuiop', 'asdfghjkl', "zxcvbnm"].map((r, i) => `<div>${[...r, ...(i === 2 ? (/['-]/.test(G.all.join('')) ? ["'", '-'] : []) : [])].map((c) => `<button data-t="${c}">${c}</button>`).join('')}${i === 2 ? '<button data-t="back" aria-label="Erase">⌫</button>' : ''}</div>`).join('')}</div>${G.mode === 'test' ? '<br><div class="acts" style="justify-content:center"><button class="go" data-a="next">Next ▶️</button></div>' : ''}`
    : `<div class="row">${Q.tiles.map((c, i) => `<button class="tile${Q.got.includes(i) ? ' used' : ''}" data-i="${i}">${c}</button>`).join('')}</div>`}`;
}
function letter(c, i) {   // a letter was chosen
  if (!Q || Q.done) return; if (Q.peek) { Q.peek = false; body(); }
  if (G.mode === 'test') { if (c === 'back') Q.got.pop(); else if (Q.got.length < 18) Q.got.push(c); note(500, .06); body(); return; }
  if (c === 'back') return; const at = Q.fill.indexOf(null); if (at < 0) return;
  if (Q.w[at] === c) { Q.fill[at] = c; if (i != null) Q.got.push(i); Q.hint = false; Q.miss = 0; note(420 + at * 45, .1); body(); if (!Q.fill.includes(null)) done(); else tips(); }
  else { Q.first = false; oops(); const e = $('slots'); e.classList.add('shake'); if (++Q.miss >= 2) { Q.hint = true; body(); } }
}
function done() {
  Q.done = true; const ok = Q.first, w = Q.w; for (const e of document.querySelectorAll('.slot')) e.classList.add('ok');
  G.q.shift(); if (G.mode === 'go') { if (!Q.again) { answer(D(), w, ok, Date.now()); if (ok) { G.right++; G.streak = (G.streak || 0) + 1; } else { G.streak = 0; G.q.push({ w, again: true }); G.len++; } } G.n++;
    const a = eggs(D()); D().warm++; put(); const hatched = eggs(D()) > a && a < DRAGONS; $('play').querySelector('.egg')?.classList.add('warm'); good(); if (ok && G.streak % 5 === 0) toast(`🔥 ${G.streak} in a row!`); top();
    next.t = setTimeout(() => (hatched ? hatch(a) : ask()), 950); return; }
  good(); G.n++; top(); tips(); next.t = setTimeout(ask, 900);
}
function next() { /* holds the timer */ }
function hatch(i) { tada(); confetti(); box(`<h2>🎉 An egg hatched!</h2><div class="egg pop" style="display:grid;place-items:center">${dragon(i)}</div><p style="font-size:24px">Meet <b>${NAMES[i]}</b>!</p>`, [['🐉 Hello!', () => ask(), 'go']]); }
$('play').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !Q) return; const x = b.dataset;
  if (b.id === 'hear') speakWord(); if (x.a === 'slow') speakWord(true); if (x.t) letter(x.t); if (x.i != null) letter(Q.tiles[x.i], +x.i);
  if (x.a === 'next') { const wrote = Q.got.join(''); if (!wrote) return toast('Spell it first!'); G.wrote.push([Q.w, wrote]); if (wrote === Q.w) G.right++; answer(D(), Q.w, wrote === Q.w, Date.now()); G.q.shift(); G.n++; put(); ask(); }
  if (x.o) spot(b, x.o);
});
function spot(b, o) {
  if (Q.done) return; if (G.mode === 'zap') { const ok = o === Q.w; Q.done = true; ok ? (G.right++, good()) : oops(); for (const q of document.querySelectorAll('.opt')) q.classList.add(q.dataset.o === Q.w ? 'yes' : 'no'); if (!ok) { G.missed.add(Q.w); } next.t = setTimeout(zapAsk, ok ? 280 : 1100); top(); return; }
  if (o === Q.w) { b.classList.add('yes'); done(); } else { Q.first = false; b.classList.add('no'); b.disabled = true; oops(); }
}
addEventListener('keydown', (e) => { if (!Q || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || !$('start').hidden) return; const c = e.key.toLowerCase();
  if (e.key === 'Enter' && G.mode === 'test') { e.preventDefault(); document.querySelector('[data-a="next"]')?.click(); return; } if (c === 'backspace') { e.preventDefault(); if (Q.kind === 'type') letter('back'); return; }
  if (!/^[a-z'-]$/.test(c) || Q.kind === 'spot') return; e.preventDefault(); if (Q.kind === 'type') letter(c); else { const i = Q.tiles.findIndex((t, k) => t === c && !Q.got.includes(k)); if (i >= 0) letter(c, i); } });
$('back').onclick = () => { if (!G) return menu(); if (G.mode === 'learn') return coach.exit(); clearTimeout(next.t); clearInterval(G.t); if (G.mode === 'go') return menu(); box('<h2>Stop now?</h2>', [['☰ Yes, stop', menu], ['▶️ Keep going', () => { if (G.mode === 'zap') zapTime(); }, 'go']]); };

function end() {
  clearInterval(G.t); const g = G; Q = null; if (g.mode === 'learn') return tips(); tada();
  if (g.mode === 'test') { const bad = g.wrote.filter(([w, o]) => w !== o); if (!bad.length) confetti();
    return box(`<h2>${bad.length ? '📝 All done!' : '💯 Perfect score!'}</h2><p style="font-size:26px">${g.right} of ${g.len} right</p>${bad.length ? `<ul class="test">${bad.map(([w, o]) => `<li><b>${esc(w)}</b><br><s>${esc(o)}</s></li>`).join('')}</ul>` : ''}`, [...(bad.length ? [['🐉 Practice the ones I missed', () => go(bad.map(([w]) => w)), 'go']] : []), ['🔁 Take it again', () => test(g.all)], ['☰ Menu', menu]]); }
  const left = PER_EGG - (D().warm % PER_EGG); if (g.right === g.n) confetti();
  box(`<div style="font-size:52px">🏕️</div><h2>${g.right >= 7 ? 'Amazing spelling!' : 'Good work!'}</h2><p>You got ${g.right} word${g.right === 1 ? '' : 's'} on the first try.</p>${eggs(D()) < DRAGONS ? `<p>🥚 ${left} more to hatch the next egg.</p>` : ''}`, [['▶️ Keep going', () => go(g.all), 'go'], ['☰ Menu', menu]]);
}
// ---- ⚡ lightning round ----
function zapTime() { clearInterval(G.t); G.t = setInterval(() => { if (document.hidden || document.querySelector('dialog[open]')) return; G.left -= .1; $('prog').firstElementChild.style.width = Math.max(0, G.left / 60) * 100 + '%'; if (G.left <= 0) zapEnd(); }, 100); }
function zap() { const w = learned(D()).filter((x) => x.length > 2); G = { mode: 'zap', all: w.length >= 6 ? w : gradeWords(), right: 0, n: 0, len: 1, left: 60, missed: new Set(), bag: [] }; $('start').hidden = true; window.jgUsage?.start(); zapAsk(); zapTime(); }
function zapAsk() { if (!G || G.left <= 0) return; if (!G.bag.length) G.bag = shuffle(G.all); const w = G.bag.pop(); Q = { w, kind: 'spot', opts: shuffle([w, ...wrongs(w, 1)]) }; $('play').className = ''; $('play').innerHTML = '<div id="ask">Tap the right spelling!</div><button id="hear" aria-label="Hear the word">🔊</button><div id="body"></div>'; body(); top(); speakWord(); }
function zapEnd() { clearInterval(G.t); clearTimeout(next.t); const g = G, a = eggs(D()); Q = null; D().warm += Math.min(6, Math.floor(g.right / 4)); put(); tada(); const hat = eggs(D()) > a && a < DRAGONS; if (hat) confetti();
  box(`<div style="font-size:52px">⚡</div><h2>${g.right} right!</h2>${hat ? `<div class="egg" style="display:grid;place-items:center">${dragon(a)}</div><p><b>${NAMES[a]}</b> hatched!</p>` : '<p>Lightning warms the egg too.</p>'}`, [['🔁 Again', zap, 'go'], ...(g.missed.size ? [[`🐉 Practice ${g.missed.size} I missed`, () => go([...g.missed])]] : []), ['☰ Menu', menu]]); }
// ---- 🎓 learn to play ----
function learn() { coach ||= new window.JGCoach({ name: '🐉 Dragon Speller', avoid: '#body, #hear', onExit: () => { clearTimeout(next.t); coach.close(); menu(); } }); G = { mode: 'learn', q: [{ w: 'cat', kind: 'peek' }, { w: 'sun', kind: 'extra' }], n: 0, len: 2, all: ['cat'] }; $('start').hidden = true; ask(); }
function tips() {
  if (G?.mode !== 'learn') return;
  if (!G.q.length && !Q) return coach.done({ title: '🎉 You’re ready!', body: '<p>Spell words to warm the egg and hatch your first dragon.</p>', buttons: [['▶️ Play for real', () => { coach.close(); go(gradeWords()); }], ['🔁 Practice again', learn]] });
  coach.show(Q.peek ? { key: 'a', title: '👀 Look and listen', body: '<p>New words show for a moment. Tap 🔊 any time to hear them.</p>', point: '#hear' } : G.n === 0 ? { key: 'b', title: '🔤 Spell it', body: '<p>Tap the letters in order.</p>', point: '#body' } : { key: 'c', title: '🤔 A trickier one', body: '<p>Some of these letters don’t belong! Listen, then spell the word.</p>', point: '#hear' });
}
if (canSay()) speechSynthesis.getVoices();
menu();
