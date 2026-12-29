// 🐉 Dragon Speller: the screens. Words and saves are in engine.js, the dragons in dragon.js, photos of lists in photo.js.
import { GRADES, PER_EGG, DRAGONS, choose, kindFor, extras, rightSoFar, answer, strength, readWords, lists, learned, due, eggs, empty, merge, reorder, sortNames, label, round, toLearn, nextList } from './engine.js';
import { dragon, egg, NAMES } from './dragon.js';
import { $, esc, box, toast, note, good, oops, tada, confetti, shuffle, canSay } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { packOf, load, send, stop, forget, linkFor } from './packs.js';
const save = smallSave({ game: 'dragon_speller', key: 'dragonSpeller.v1', empty, merge, changed: () => { if (!G) menu(); refresh(); } });
let G = null, Q = null, coach = null;
const D = () => save.data, put = () => { D().t = Date.now(); save.put(); }, gradeWords = () => GRADES[D().g ?? 1][1];

function menu() {
  G = Q = null; clearTimeout(next.t); try { speechSynthesis.cancel(); } catch (e) { /* no voice here */ } const d = D(), n = eggs(d), L = lists(d), old = learned(d), dd = due(d, Date.now()), top = focus(d.cur) || find(L.at(-1)?.[0]) || focus(sets().flatMap((s) => s.l.map(([k]) => s.pre + k))[0]), left = PER_EGG - (d.warm % PER_EGG);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div class="egg" style="display:grid;place-items:center">${n >= DRAGONS ? dragon(d.warm % DRAGONS) : egg(n, (d.warm % PER_EGG) / PER_EGG)}</div><h2>Dragon Speller</h2><p>${n >= DRAGONS ? 'You hatched every dragon!' : `Spell ${left} more word${left === 1 ? '' : 's'} to hatch this egg!`}</p>
    ${top ? `<button class="wide go" data-list="${top.key}">▶️ ${esc(label(top.n))}<br><small>${top.set ? `${esc(top.set)} · ` : ''}${tally(top.w)}</small></button>` : ''}<button class="wide ${top ? '' : 'go'}" data-do="grade">${top ? '🎒' : '▶️'} ${d.g == null ? 'Pick a grade' : `${GRADES[d.g][0]}${d.g ? ' grade' : ''} words`}</button>
    ${old.length >= 6 ? `<button class="wide" data-do="mix">🌀 Big Mix<br><small>${dd.length ? `${dd.length} old word${dd.length === 1 ? '' : 's'} ready to practice` : 'All the words you’ve learned'}</small></button><button class="wide" data-do="zap">⚡ Lightning Round<br><small>How many can you spell in 90 seconds?${d.zap ? ` Your best: ${d.zap}` : ''}</small></button>` : ''}
    <button class="wide" data-do="add">📷 Add a spelling list</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>${save.user() ? '<p>☁️ Words and dragons are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your words and dragons</button>'}<a class="wide" href="../">🏠 All games</a></div>
    ${sets().map((s) => `<div class="card" data-set="${s.code}"><h3>${s.own ? '📋 My spelling lists' : `📚 ${esc(s.n)}`}</h3>${s.l.map(([k, n, w]) => `<div class="li"><button class="wide" data-list="${s.pre}${k}">${esc(label(n))}<br><small>${tally(w)}</small></button>${s.own ? `<button class="ic" data-edit="${k}" aria-label="Change ${esc(label(n))}">✏️</button>` : ''}</div>`).join('')}
      ${s.own ? `${s.l.length > 1 ? '<button class="wide" data-do="order">↕️ Change the order</button>' : ''}<button class="wide" data-do="share">🔗 Share with a link</button>` : `<button class="wide" data-off="${s.code}">✖️ Take these off</button>`}</div>`).join('')}
    <div class="card"><h3>🎒 Pick a grade</h3><div class="gr">${GRADES.map(([g], i) => `<button data-g="${i}" class="${i === d.g ? 'on' : ''}">${g}</button>`).join('')}</div></div>
    <div class="card"><h3>🧩 Letter tiles</h3><p>For beginners: shows the letters to choose from until a word is learned. Leave it off to spell with no hints.</p><div class="two"><button class="wide${d.help ? '' : ' go'}" data-help="0">Off</button><button class="wide${d.help ? ' go' : ''}" data-help="1">On</button></div></div>
    <div class="card"><h3>🐉 My dragons: ${Math.min(n, DRAGONS)} of ${DRAGONS}</h3><div class="den">${NAMES.map((x, i) => `<div class="${i < n ? '' : 'no'}">${dragon(i)}${i < n ? x : '?'}</div>`).join('')}</div></div>`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.help) { D().help = +x.help; put(); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.g != null) { D().g = +x.g; put(); const y = $('start').scrollTop; menu(); $('start').scrollTop = y; }
  if (x.list) pickRound(x.list); if (x.edit) editor(x.edit); if (x.do === 'order') order(); if (x.do === 'share') share();
  if (x.off) box('<h2>Take these lists off?</h2><p>Words you’ve learned stay. Open the link again to get the lists back.</p>', [['✖️ Yes, take them off', () => { D().packs[x.off] = { x: 1, t: Date.now() }; forget(x.off); put(); menu(); }], ['↩️ Keep them', null]]);
  if (x.do === 'grade') D().g == null ? box('<h2>🎒 What grade?</h2><p>You can change it any time.</p>', GRADES.map(([g], i) => [i ? `${g} grade` : 'Kindergarten', () => { D().g = i; put(); go(gradeWords()); }])) : go(gradeWords()); if (x.do === 'mix') { const dd = due(D(), Date.now()); go(dd.length >= 6 ? dd.slice(0, 14) : learned(D())); }
  if (x.do === 'zap') zap(); if (x.do === 'add') add(); if (x.do === 'learn') learn();
  if (x.do === 'sign' && await save.signIn('Your words and dragons will be there on any device.')) menu();
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>🔊 Listen to the word, spell it, then tap ✅. 🐢 says it slowly, twice.</p><p>🥚 Every word you spell warms the egg. Warm it up to hatch a dragon!</p><p>💪 Miss one? You see what you got right and try again, and the word comes back later.</p><p>📷 Take a photo of your school list to practice those words. Tap a list to practice it, add words from the lists before it, or take a test. A word is <b>learned</b> when you spell it right twice, or once on a test. 🔗 shares your lists with a class.</p>', [['👍 Got it', null, 'go']]);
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
  const keep = () => { const w = readWords($('ta').value); if (!w.length) { toast('Add at least one word.'); setTimeout(() => editor(id, words, msg)); return; } const k = id || 'l' + Date.now().toString(36); D().lists[k] = { n: $('nm').value.trim().slice(0, 30) || n, w, t: l?.t || Date.now(), u: Date.now(), ...(l?.o ? { o: l.o } : {}) }; if (!id) D().cur = k; changedLists([k]); put(); menu(); refresh(); toast(`📋 Saved ${w.length} words!`); if (!id) box(`<h2>📋 ${w.length} words saved</h2>`, [['▶️ Start spelling', () => pickRound(k), 'go'], ...mine().map(([c, p]) => [`🔗 Add it to ${esc(p.n)}`, () => { const q = D().packs[c]; q.l = [...new Set([...q.l, k])]; q.d = 1; q.t = Date.now(); put(); refresh(); toast('🔗 Added to your link!'); }]), ['Later', null]]); };
  const d = box(`<h2>${id ? '✏️ Change this list' : '📋 Your words'}</h2><p>${msg || 'Put one word on each line.'}</p><input class="t" id="nm" maxlength="30" aria-label="List name"><p></p><textarea id="ta" aria-label="Words" autocapitalize="none" autocorrect="off" spellcheck="false"></textarea>`,
    [['💾 Save list', keep, 'go'], ...(id ? [['🗑️ Throw away', () => box('<h2>Throw away this list?</h2><p>Words you’ve learned stay in your Big Mix.</p>', [['🗑️ Yes', () => { changedLists([id]); D().lists[id] = { x: Date.now() }; put(); menu(); refresh(); }], ['↩️ Keep it', null]])]] : []), ['↩️ Back', null]]);
  d.querySelector('#nm').value = n; d.querySelector('#ta').value = (words || l.w).join('\n');
}

// ---- the lists: mine first, then each 🔗 link's ----
const mine = () => Object.entries(D().packs).filter(([, p]) => p.own);
function sets() {
  const d = D(), L = lists(d), P = Object.entries(d.packs).filter(([, p]) => !p.own && !p.x).sort((a, b) => a[1].t - b[1].t);
  return [...(L.length ? [{ own: 1, code: 'mine', pre: '', n: '', l: L.map(([k, l]) => [k, l.n, l.w]) }] : []), ...P.map(([code]) => ({ code, pre: code + '/', ...packOf(code) })).filter((s) => s.l)];
}
function find(key) { for (const s of sets()) { const i = s.l.findIndex(([k]) => s.pre + k === key); if (i >= 0) return { key, set: s.n, n: s.l[i][1], w: s.l[i][2], first: s.l[0][1], prev: s.l[i - 1]?.[1], before: s.l.slice(0, i).flatMap((x) => x[2]) }; } return null; }
const tally = (w) => { const left = toLearn(D(), w).length; return left ? `${w.length - left} of ${w.length} learned` : `✅ All ${w.length} learned`; };
// the list to work on: this one until it's learned, then the next in its set
function focus(key) { const s = sets().find((x) => x.l.some(([k]) => x.pre + k === key)); if (!s) return null; const i = nextList(D(), s.l.map((x) => x[2]), s.l.findIndex(([k]) => s.pre + k === key)); return find(i < 0 ? key : s.pre + s.l[i][0]); }
// tap a list: just that one, or with words from the lists before it; practice or a test
function pickRound(key) {
  const l = find(key); if (!l) return menu(); D().cur = key; put(); const old = new Set(l.before.filter((w) => !l.w.includes(w))).size, opts = [5, 10, 20].filter((n, i, a) => old >= n || (!i && old) || (i && old > a[i - 1]));
  const n = () => (old && D().mix ? Math.min(D().mix, old) : 0), words = () => round(D(), l.w, l.before, n(), 40), need = toLearn(D(), l.w), some = need.length && need.length < l.w.length;
  const only = () => { go(need, need.length, start); G.key = key; };
  const start = () => { const w = round(D(), l.w, l.before, n()); go(w, w.length, start); G.key = key; };
  const e = box(`<h2>📋 ${esc(label(l.n))}</h2>${old ? `<p>Add words from earlier lists (${l.first === l.prev ? esc(label(l.first)) : `${esc(label(l.first))} to ${esc(label(l.prev))}`})?</p><div class="gr mx"></div>` : ''}<p class="cnt"></p>`,
    [...(some ? [[`🎯 Just the ${need.length} I still need`, only, 'go']] : []), [`🐉 Practice${some ? ' them all' : ''}`, start, some ? '' : 'go'], ['📝 Test, like at school', () => { test(words()); G.key = key; }], ['↩️ Back', menu]]);
  const draw = () => { if (old) e.querySelector('.mx').innerHTML = [0, ...opts].map((k) => `<button data-m="${k}" class="${n() === Math.min(k, old) ? 'on' : ''}" aria-pressed="${n() === Math.min(k, old)}">${k ? `+${Math.min(k, old)}` : 'None'}</button>`).join(''); e.querySelector('.cnt').innerHTML = `<b>${l.w.length} word${l.w.length === 1 ? '' : 's'}${n() ? ` + ${n()} from earlier lists` : ''}</b><br><small>${tally(l.w)}</small>`; };
  if (old) e.querySelector('.mx').onclick = (v) => { const b = v.target.closest('[data-m]'); if (b) { D().mix = +b.dataset.m; put(); draw(); } }; draw();
}
function order() {
  let ids = lists(D()).map(([k]) => k); const e = box('<h2>↕️ Change the order</h2><p>First list at the top. When you practice a list, the ones above it are the earlier ones.</p><button class="wide" data-s>🔢 Sort by name or number</button><div class="ord"></div>', [['💾 Save this order', () => { reorder(D(), ids, Date.now()); changedLists(ids); put(); menu(); refresh(); toast('↕️ Saved!'); }, 'go'], ['↩️ Back', null]]);
  const draw = () => { e.querySelector('.ord').innerHTML = ids.map((k, i) => `<div class="li"><b>${esc(label(D().lists[k].n))}</b><button class="ic" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>⬆️</button><button class="ic" data-up="${i + 1}" aria-label="Move down" ${i < ids.length - 1 ? '' : 'disabled'}>⬇️</button></div>`).join(''); };
  e.querySelector('.ord').onclick = (v) => { const b = v.target.closest('[data-up]'); if (!b || b.disabled) return; const i = +b.dataset.up; [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; draw(); };
  e.querySelector('[data-s]').onclick = () => { ids = sortNames(D(), ids); draw(); }; draw();
}
// ---- 🔗 sharing (packs.js) ----
function changedLists(ids) { for (const [, p] of mine()) if (p.l.some((k) => ids.includes(k))) { p.d = 1; p.t = Date.now(); } }
let busy = false;
async function refresh() {   // send my changes, and get the newest of other people's
  if (busy) return; busy = true; let news = false;
  try {
    if (save.user()) for (const [c, p] of mine()) if (p.d && p.l.some((k) => D().lists[k]?.w)) { const at = p.t; try { await send(D(), c, p.n, p.l); const q = D().packs[c]; if (q?.own && q.t === at) { delete q.d; q.t++; put(); } } catch (e) { console.warn('share', e); } }
    for (const [c, p] of Object.entries(D().packs)) if (!p.own && !p.x && !refresh.got.has(c)) { refresh.got.add(c); const was = JSON.stringify(packOf(c)); try { const n = await load(c); if (n && JSON.stringify(n) !== was) news = true; } catch (e) { refresh.got.delete(c); } }
  } finally { busy = false; }
  if (news && !G) menu();
}
refresh.got = new Set();
async function share() {
  if (!save.user() && !await save.signIn('Then you can change your lists later and everyone with the link gets the change.')) return;
  const M = mine(); if (!M.length) return makeLink(); box('<h2>🔗 Share your lists</h2>', [...M.map(([c, p]) => [`🔗 ${esc(p.n)}`, () => linkBox(c), 'go']), ['➕ Make another link', () => makeLink()], ['↩️ Back', null]]);
}
function makeLink(code, was) {   // was: what was typed and ticked, after a problem
  const p = was || D().packs[code], L = lists(D()), e = box(`<h2>🔗 ${code ? 'Change this link' : 'Share your lists'}</h2><p>${was?.err ? esc(was.err) : 'Give them a name, like “5th grade spelling”. Everyone with the link sees it.'}</p><input class="t" id="nm" maxlength="40" aria-label="Name for these lists" placeholder="Name"><p></p><div class="pk">${L.map(([k, l]) => `<label><input type="checkbox" value="${k}" ${!p || p.l.includes(k) ? 'checked' : ''}> ${esc(label(l.n))} <small>${l.w.length} words</small></label>`).join('')}</div>`,
    [[code ? '💾 Save' : '🔗 Make the link', async () => {
      const n = e.querySelector('#nm').value.trim(), l = [...e.querySelectorAll('.pk input:checked')].map((x) => x.value), again = (err) => makeLink(code, { n, l, err });
      if (!n) return again('Give them a name first.'); if (!l.length) return again('Tick at least one list.');
      box('<h2>🔗 One moment…</h2>', [['↩️ Back', null]]); try { const c = await send(D(), code || null, n, l); D().packs[c] = { n, own: 1, l, t: Date.now() }; put(); linkBox(c); } catch (x) { again(/link gone/.test(x.message) ? 'This link was stopped. Make a new one.' : x.message || 'That didn’t work. Check your internet and try again.'); }
    }, 'go'], ['↩️ Back', null]]);
  e.querySelector('#nm').value = p?.n || '';
}
function linkBox(c) {
  const p = D().packs[c], url = linkFor(c), copy = async () => { try { await navigator.clipboard.writeText(url); toast('📋 Copied!'); } catch (e) { toast('Press and hold the link to copy it.', 2500); } linkBox(c); };
  box(`<h2>🔗 ${esc(p.n)}</h2><p>Anyone who opens this link gets ${p.l.length === 1 ? 'this list' : `these ${p.l.length} lists`}, in your order. No account needed.</p><p class="url">${esc(url)}</p><p><small>When you change a list or the order, they get it too. They can’t change yours.</small></p>`,
    [['📤 Share', async () => { if (!navigator.share) return copy(); try { await navigator.share({ title: p.n, text: `${p.n}: practice these spelling words in Dragon Speller`, url }); } catch (e) { if (e?.name !== 'AbortError') return copy(); } linkBox(c); }, 'go'], ['📋 Copy the link', copy], ['✏️ Change what’s in it', () => makeLink(c)],
      ['🗑️ Stop sharing', () => box('<h2>Stop sharing?</h2><p>The link won’t open any more. People who already have the lists keep the copy on their device.</p>', [['🗑️ Yes, stop', async () => { try { await stop(c); D().packs[c] = { x: 1, t: Date.now() }; put(); toast('The link is off.'); } catch (e) { toast('That didn’t work. Check your internet and try again.', 3000); } }], ['↩️ Keep it', () => linkBox(c)]])], ['↩️ Done', menu]]);
}
async function openLink(code) {   // ?lists=<code>
  box('<h2>📚 Getting your lists…</h2>', [['↩️ Back', null]]); let p = null;
  try { p = await load(code); } catch (e) { return box('<h2>📡 No internet?</h2><p>The lists didn’t load.</p>', [['🔄 Try again', () => openLink(code), 'go'], ['↩️ Not now', null]]); }
  history.replaceState(null, '', location.pathname);
  if (!p) return box('<h2>🔗 This link isn’t working any more</h2><p>Ask for a new one.</p>', [['👍 OK', null, 'go']]);
  const was = D().packs[code]; refresh.got.add(code);
  if (!was?.own) { D().packs[code] = { n: p.n, t: Date.now() }; put(); } menu(); const words = p.l.reduce((s, x) => s + x[2].length, 0);
  box(`<h2>📚 ${esc(p.n)}</h2><p>${was?.own ? 'This is your own link. It works!' : `You’ve got ${p.l.length} spelling list${p.l.length === 1 ? '' : 's'} with ${words} words. They stay here, so you don’t need the link again.`}</p>`, [['▶️ Pick a list', () => document.querySelector(`[data-set="${was?.own ? 'mine' : code}"]`)?.scrollIntoView({ block: 'start' }), 'go']]);
}

// ---- an adventure ----
function go(words, n = 8, more = () => go(words)) { G = { mode: 'go', q: choose(D(), words, n).map((w) => ({ w })), n: 0, right: 0, all: words, more, warm0: D().warm }; G.len = G.q.length; $('start').hidden = true; window.jgUsage?.start(); ask(); }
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
  if (G.mode === 'test') { G.wrote.push([Q.w, got]); if (ok) G.right++; answer(D(), Q.w, ok, Date.now(), true); G.q.shift(); G.n++; put(); ask(); return; }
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
  // a list was practiced: how much of it is learned, and the next one once it all is
  const l = g.key && find(g.key), nx = l && !toLearn(D(), l.w).length && focus(g.key), next1 = nx && nx.key !== g.key ? [[`➡️ Next: ${esc(label(nx.n))}`, () => pickRound(nx.key), 'go']] : [], told = l ? `<p>📋 <b>${esc(label(l.n))}</b>: ${tally(l.w)}</p>` : '', again = (f) => () => { f(); G.key = g.key; };
  if (g.mode === 'test') { const bad = g.wrote.filter(([w, o]) => w !== o); if (!bad.length) confetti();
    return box(`<h2>${bad.length ? '📝 All done!' : '💯 Perfect score!'}</h2><p style="font-size:26px">${g.right} of ${g.len} right</p>${told}${bad.length ? `<ul class="test">${bad.map(([w, o]) => `<li><b>${esc(w)}</b><br><s>${esc(o)}</s></li>`).join('')}</ul>` : ''}`, [...(bad.length ? [['🐉 Practice the ones I missed', again(() => go(bad.map(([w]) => w))), 'go']] : []), ...next1, ['🔁 Take it again', again(() => test(g.all))], ['☰ Menu', menu]]); }
  const left = PER_EGG - (D().warm % PER_EGG); if (g.right === g.n) confetti();
  box(`<div style="font-size:52px">🏕️</div><h2>${g.right >= 7 ? 'Amazing spelling!' : 'Good work!'}</h2><p>You got ${g.right} word${g.right === 1 ? '' : 's'} on the first try.</p>${told}${eggs(D()) < DRAGONS ? `<p>🥚 ${left} more to hatch the next egg.</p>` : ''}`, [...next1, ['▶️ Keep going', again(() => g.more()), next1.length ? '' : 'go'], ['☰ Menu', menu]]);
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
const shared = new URLSearchParams(location.search).get('lists'); if (/^[0-9a-f]{10}$/.test(shared || '')) openLink(shared);
