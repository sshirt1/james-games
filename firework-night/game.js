// 🎆 Firework Night: the screens. Shows and links are in engine.js, how fireworks fly and sound in sky.js.
import * as E from './engine.js';
import { Sky, Sound } from './sky.js';
import { placePic } from './places.js';
import { openBuilder, building } from './builder.js';
import { $, esc, box, toast, pick } from '../pinochle/js/kidkit.js';
import { loud, iPhone } from '../pinochle/js/loud.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const { K, KINDS, COLORS, SCENES } = E, snd = new Sound(), sky = new Sky($('sky'), snd);
const save = smallSave({ game: 'firework_night', key: 'fireworkNight.v1', empty: E.empty, merge: E.merge, changed: () => { if (!$('start').hidden) menu(); } });
const ANY = -1, LETTER = -2, SHAPES = [K.heart, K.star, K.smile, K.cat, K.butterfly, K.fish, K.flag, K.planet, K.dog, K.bunny, K.moon, K.sun, K.crown, K.note, K.blossom, K.clover, K.snow, K.diamond, K.bolt, K.rocket, K.baseball, K.balloon, K.icecream, K.boat, K.house, K.cupcake, K.trophy, K.bird, K.pizza, K.peace];
// the order in the row at the bottom
const ROW = [K.ball, K.flower, K.willow, K.heart, K.smile, K.star, K.atom, K.rain, K.shooting, K.triple, K.chameleon, K.magic, K.confetti, K.whistle, K.screw, K.brocade, K.dahlia, K.crackle, K.multi, K.spider, K.waterfall, K.mine, K.candle, K.rapid, K.pinwheel, K.pistil, K.strobe, K.palm, K.horsetail, K.twinkle, K.split, K.double, K.ring, K.spinner, K.wiggle, K.bees, K.swirl, K.jelly, K.fountain, K.comets]; for (const k of E.GROUPS[2][1]) if (!ROW.includes(k)) ROW.push(k);
const WORD_KEY = 'fireworkNight.word'; let word = ''; try { word = E.wordText(localStorage.getItem(WORD_KEY)); if (!E.wordOk(word)) word = ''; } catch (e) { /* */ }   // the last word typed, on this device
let finRow = false, lastFin = -1, kind = ANY, color = ANY, size = 1, letter = 'A', show = null, kept = true, rec = null, playing = null, coach = null, P = null, given = false;
const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const about = (sh) => `${sh.ev.length} firework${sh.ev.length === 1 ? '' : 's'} · ${clock(E.lengthOf(sh.ev))}`;

// ---- the buttons at the bottom ----
function tools() {
  const b = (v, e, n) => `<button data-kind="${v}" aria-pressed="${kind === v}">${e}<small>${n}</small></button>`, one = (i) => b(i, KINDS[i][1], KINDS[i][2]);
  $('tools').classList.toggle('fins', finRow);
  $('kinds').innerHTML = finRow ? `<button data-fin="-1">🎲<small>Surprise</small></button>` + [K.fMega, K.fHomer, ...E.FINALES.filter((k) => k !== K.fMega && k !== K.fHomer)].map((k) => `<button data-fin="${k}"${k === K.fMega ? ' class="mega"' : ''}>${KINDS[k][1]}<small>${KINDS[k][2]}</small></button>`).join('')
    : b(ANY, '🎲', 'Surprise') + '<button data-all="1">📚<small>See all</small></button>' + ROW.slice(0, 6).map(one).join('') + b(LETTER, `<b>${esc(letter)}</b>`, 'Letters') + b(K.word, '🔤', word ? esc(word) : 'Words') + ROW.slice(6).map(one).join('');
  $('cols').innerHTML = [0, 1, 2].map((s) => `<button class="sz s${s}" data-size="${s}" aria-pressed="${size === s}" aria-label="${['Small', 'Medium', 'Giant'][s]}"><i></i></button>`).join('') + '<span class="gap"></span>' + `<button data-col="-1" aria-pressed="${color === ANY}" aria-label="Any color">🎲</button>` +
    COLORS.map(([n, c], i) => `<button data-col="${i}" aria-pressed="${color === i}" aria-label="${n}"><i style="--c:${c}${i === E.RAINBOW ? ';background:conic-gradient(#ff3b30,#ffd34d,#38f06a,#2fe6e0,#3d7bff,#a855ff,#ff3b30)' : ''}"></i></button>`).join('');
  bar();
}
function bar() {
  $('rec').innerHTML = rec ? '<span>⏹️</span>Stop' : '<span>⏺️</span>Record'; $('rec').classList.toggle('on', !!rec); $('play').innerHTML = '<span>▶️</span>My show'; $('play').disabled = !!rec || !show || !!P; $('place').textContent = SCENES[sky.scene][1]; $('showPlace').innerHTML = `${SCENES[sky.scene][1]}<small>Place</small>`; $('fin').innerHTML = finRow ? '<span>↩️</span>Back' : '<span>💥</span>Finale!';
}
const keepScroll = (f) => { const a = $('kinds').scrollLeft, b = $('cols').scrollLeft; f(); $('kinds').scrollLeft = a; $('cols').scrollLeft = b; };
$('tools').onclick = (e) => {
  const d = e.target.closest('button')?.dataset; if (!d) return; snd.wake();
  if (d.fin != null) { bigEnd(+d.fin); return; } if (d.all) { if (!P) all(); return; }
  if (d.kind != null) { if (+d.kind === LETTER) { if (!P) letters(); return; } if (+d.kind === K.word) { if (!P) words(); return; } if (P && P.s === 1 && +d.kind !== K.smile) { toast('Tap Smiley this time'); return; } kind = +d.kind; keepScroll(tools); tip('kind'); }
  if (d.col != null) { color = +d.col; keepScroll(tools); } if (d.size != null) { size = +d.size; keepScroll(tools); }
};
// 📚 every kind, sorted
function all() {
  const d = box(`<h2>📚 All the fireworks</h2>${E.GROUPS.map(([n, l]) => `<h3>${n}</h3><div class="allk">${l.map((k) => `<button data-pick="${k}" aria-pressed="${k === kind}"><span>${KINDS[k][1]}</span>${KINDS[k][2]}</button>`).join('')}</div>`).join('')}`, [['↩️ Back', null]]), was = d.onclick;
  d.scrollTop = 0; d.onclick = (e) => { const k = e.target.closest('[data-pick]')?.dataset.pick; if (k == null) return was(e); kind = +k; d.close(); tools(); document.querySelector(`[data-kind="${k}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' }); };
}
function letters() {
  const d = box(`<h2>🔤 Pick a letter</h2><p>${matchMedia('(pointer:fine)').matches ? 'Or just type on the keyboard any time!' : 'Then tap the sky.'}</p><div class="abc">${[...E.LETTERS].map((c) => `<button data-abc="${c}">${c}</button>`).join('')}</div>`, [['↩️ Back', null]]), was = d.onclick;
  d.onclick = (e) => { const c = e.target.closest('[data-abc]')?.dataset.abc; if (!c) return was(e); letter = c; kind = LETTER; d.close(); keepScroll(tools); };
}
// 🔤 a whole word or name, spelled out across the sky
function words() {
  const d = box(`<h2>🔤 Type a word</h2><p>A name, a word or a short message. Then tap the sky!</p><input id="wordIn" class="wordin" maxlength="${E.WORD_MAX}" value="${esc(word)}" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="done" aria-label="Your word">`, [['✅ Use it', () => useWord($('wordIn').value), 'go'], ['↩️ Back', null]]);
  const i = $('wordIn'); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); d.close(); useWord(i.value); } }; setTimeout(() => { i.focus(); i.select(); }, 60);
}
function useWord(v) {
  const t = E.wordText(v); if (!t) { toast('Type some letters first!'); return; } if (!E.wordOk(t)) { toast('Let’s pick a different word.', 2600); return; }
  word = t; kind = K.word; try { localStorage.setItem(WORD_KEY, word); } catch (e) { /* */ } keepScroll(tools); toast('👆 Now tap the sky!', 1800);
}

// ---- setting them off ----
let lastTap = 0;
function launch(x, y, k = kind, c = color) {
  const now = performance.now(); if (now - lastTap < 60) return; lastTap = now; snd.wake();
  if (k === ANY) k = pick([K.ball, K.ball, K.flower, K.flower, K.willow, K.palm, K.ring, K.crackle, K.split, K.twinkle, K.double, K.bees, K.dahlia, K.dahlia, K.pistil, K.brocade, K.brocade, K.spider, K.strobe, K.horsetail, K.multi, K.multi, K.wiggle, K.spinner, K.swirl, K.atom, K.triple, K.chameleon, K.chameleon, K.rain, K.shooting, K.magic, K.confetti, pick(SHAPES), pick(SHAPES), pick(SHAPES), pick(SHAPES), pick(SHAPES), pick(SHAPES), pick(SHAPES), pick(SHAPES)]); if (k === LETTER) k = E.letterKind(letter);
  if (c === ANY) c = [K.willow, K.palm, K.fountain, K.brocade, K.horsetail, K.waterfall, K.spider, K.rain].includes(k) && Math.random() < .6 ? 0 : k === K.smile ? pick([0, 0, 2, 7]) : k === K.heart ? pick([1, 7]) : E.isFinale(k) || Math.random() < .12 ? E.RAINBOW : pick([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  if (k === K.word && !word) { words(); return; }
  const ev = [0, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)), k, c, size]; if (k === K.word) ev.push(word);
  if (rec) {
    if (rec.ev.length + rec.base.length >= E.MAX) { toast('That’s a full show! Tap Stop.', 2500); return; }
    if (rec.t0 == null) rec.t0 = sky.t - 300; ev[0] = sky.t - rec.t0; if (ev[0] > E.MAX_MS) { stopRec(); return; } rec.ev.push(ev);
    const [e] = E.decode(E.encode({ sc: 0, ev: [ev] })).ev; sky.fire(e);   // exactly what the link will show
  } else sky.fire(ev);
  tip(E.isFinale(k) ? 'fin' : 'tap');
}
$('sky').addEventListener('pointerdown', (e) => { if (playing || !$('start').hidden) return; e.preventDefault(); const r = $('sky').getBoundingClientRect(); launch((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
// 💥 the finales: Finale! swaps the row for them, so the sky stays in view
$('fin').onclick = () => { snd.wake(); if (P) { if (P.s < 3) toast('Soon!'); else bigEnd(K.finale); return; } finRow = !finRow; tools(); $('kinds').scrollLeft = 0; };
function bigEnd(k) {
  if (rec?.ev.some((e) => E.isFinale(e[3]) && sky.t - rec.t0 - e[0] < E.finaleMs(e[3], e[1], e[2], e[4]) - 6000) || sky.queue.length > 30) { toast('💥 One finale at a time!'); return; }
  if (k < 0) k = pick(E.FINALES.filter((x) => x !== lastFin)); lastFin = k; finRow = false; tools(); if (!P) toast(k === K.fMega ? '🤯 MEGA FINALE! Hold on…' : `${KINDS[k][1]} ${KINDS[k][2]}!`, 2200); launch(Math.random(), Math.random(), k);
}
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || $('dlg').open || building() || document.getElementById('cloudLogin') || !$('start').hidden || P) return; if (playing) { if (e.key === 'Escape') endPlay(true); return; } const k = E.letterKind(e.key); if (e.key.length === 1 && k >= 0) launch(.12 + Math.random() * .76, .15 + Math.random() * .3, k); else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); launch(.1 + Math.random() * .8, .12 + Math.random() * .35, ANY); } });

// ---- ⏺️ recording ----
const sure = (go) => (kept || !show ? go() : box('<h2>Your show isn’t saved!</h2><p>Lose it and go on?</p>', [['💾 Save it first', () => { if (keep()) { toast('💾 Saved in ☰ My shows!'); go(); } }, 'go'], ['🗑️ Yes, lose it', () => { kept = true; go(); }], ['↩️ Back', null]]));
$('rec').onclick = () => {
  snd.wake(); if (P) { toast('You can record after practice!'); return; } if (rec) { stopRec(); return; }
  if (show && !given) box('<h2>⏺️ Record</h2>', [['🆕 A new show', () => sure(() => startRec(null)), 'go'], ['➕ Add more to my show', () => startRec(show)], ['🧩 Build one step by step', build], ['↩️ Back', null]]); else box('<h2>⏺️ Make a show</h2><p>Tap the sky while it records, or build it step by step, with the timing done for you.</p>', [['⏺️ Record as I tap', () => startRec(null), 'go'], ['🧩 Build it step by step', build], ['↩️ Back', null]]);
};
function startRec(base) { sky.clear(); rec = { base: base?.ev || [], ev: [], t0: base ? sky.t : null }; if (base) for (const e of base.ev) sky.at(e[0], e); toast(base ? '⏺️ Your show is playing. Add to it!' : '⏺️ Recording starts with your first firework!', 2600); bar(); }
function stopRec() {
  if (!rec) return; const ev = [...rec.base, ...rec.ev].sort((a, b) => a[0] - b[0]), any = rec.ev.length; rec = null; $('title').textContent = ''; if (!any) { sky.queue = []; bar(); toast('Nothing new was recorded'); return; }
  show = E.clean({ sc: sky.scene, ev }); kept = given = false; bar(); ready();
}
const ready = () => box(`<div style="font-size:54px">🎬</div><h2>Your show is ready!</h2><p>${about(show)}</p>`, [['▶️ Watch it', () => run(show), 'go'], ['📤 Share it', () => share(show)], ['💾 Keep it', keepIt], ['🎆 Back to the sky', null]]);
function keep() {
  const s = E.encode(show), old = E.list(save.data); if (old.some(([, v]) => v.s === s)) { kept = true; toast('💾 Already saved!'); return true; }
  if (old.length >= E.MAX_SHOWS) { toast(`You have ${E.MAX_SHOWS} shows. Throw one away first (☰).`, 3200); return false; }
  const id = 's' + Date.now().toString(36); save.data.shows[id] = { n: Math.max(0, ...old.map(([, v]) => v.n)) + 1, s, t: Date.now() }; save.put(); kept = true; return id;
}
// 💾 Keep it: saved at once, then a name if they want one (and, without an account, a word about signing in)
function keepIt() {
  const id = keep(); if (!id) return; const after = () => { if (!save.user()) box('<h2>💾 Saved on this device</h2><p>Sign in to keep your shows on every device.</p>', [['🔑 Sign in', signIn, 'go'], ['Not now', null]]); else toast('💾 Saved in ☰ My shows!'); };
  if (id !== true) rename(id, after, true);
}
// ✏️ a name for a saved show, only on this device and account (a shared link never carries it)
function rename(id, then = () => {}, first = false) {
  const v = save.data.shows[id]; if (!v?.s) return;
  const d = box(`<h2>${first ? '💾 Saved! Give it a name?' : '✏️ Name this show'}</h2><input id="nameIn" class="wordin namein" maxlength="${E.NAME_MAX}" value="${esc(v.m || '')}" placeholder="Show ${v.n}" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="The show's name">`,
    [['✅ Save the name', () => go($('nameIn').value), 'go'], [first ? 'Skip' : '↩️ Back', then]]), inp = $('nameIn');
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); d.close(); go(inp.value); } }; setTimeout(() => { inp.focus(); inp.select(); }, 60);
  function go(t) {
    const m = E.showName(t); if (m && !E.nameOk(m)) { toast(/[a-z0-9]/i.test(m) ? 'Let’s pick a different name.' : 'Use some letters in the name!', 2600); setTimeout(() => rename(id, then, first), 50); return; }
    const w = save.data.shows[id]; if (!w?.s) return; if (m) w.m = m; else delete w.m; w.mt = Date.now(); save.put(); if (!$('start').hidden) menu(); if (m) toast(`✏️ It’s called “${m}”`); then();
  }
}
async function share(sh) {
  const url = new URL('./', location.href); url.search = ''; url.hash = 'show=' + E.encode(sh);
  try { if (navigator.share) await navigator.share({ title: 'Firework Night', text: 'Watch my fireworks show!', url: url.href }); else { await navigator.clipboard.writeText(url.href); toast('🔗 Link copied! Anyone with it can watch.', 2600); } } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t share just now.'); }
}

// ---- 🧩 building a show step by step (builder.js) ----
function build() {
  if (P) return; stopRec(); $('start').hidden = true; tools();
  openBuilder({ sky, snd, places: (then) => places(then), watch: (sh, after) => run(sh, false, after), closed: () => {},
    done: (sh) => sure(() => { show = sh; kept = given = false; bar(); ready(); }) });
}

// ---- ▶️ watching a show ----
function run(sh, ready, after) {
  stopRec(); snd.wake(); sky.clear(); if (ready && fav != null) sh.sc = fav; if (sky.scene !== sh.sc) sky.setScene(sh.sc); $('start').hidden = true; document.body.classList.add('show'); $('stop').hidden = $('showPlace').hidden = false; bar();
  const lead = 900 - Math.min(900, sh.ev[0]?.[0] || 0); for (const e of sh.ev) sky.at(e[0] + lead, e); playing = { sh, ready, after, end: sky.t + lead + E.lengthOf(sh.ev) + 1200 };
}
function endPlay(early) {
  if (!playing) return; const { sh, ready: made, after } = playing; playing = null; if (early) sky.clear(); document.body.classList.remove('show'); $('stop').hidden = $('showPlace').hidden = true; bar(); if (after) { after(); return; } if (early && !given && !made) return;
  if (made) box('<div style="font-size:54px">👏</div><h2>What a show!</h2>', [['🎆 Make my own', () => enter(), 'go'], ['🎇 Watch another one', () => run(E.readyMade(Date.now() % 1e9), true)], ['📤 Share this one', () => { share(sh); enter(); }], ['☰ Menu', () => menu()]]);
  else if (given) box('<div style="font-size:54px">👏</div><h2>What a show!</h2>', [['🔁 Watch it again', () => run(sh)], ['🎆 Make my own', () => enter(), 'go'], ['💾 Keep this one', () => { keepIt(); enter(); }]]);
  else box('<div style="font-size:54px">👏</div><h2>What a show!</h2>', [['🔁 Watch it again', () => run(sh)], ['📤 Share it', () => share(sh), 'go'], ...(kept ? [] : [['💾 Keep it', keepIt]]), ['🎆 Back to the sky', null]]);
}
$('stop').onclick = () => endPlay(true); $('play').onclick = () => show && run(show);

// ---- start screen ----
function enter() { snd.wake(); $('start').hidden = true; window.jgUsage?.start(); tools(); if (!P) toast('👆 Tap the sky!', 2200); }
const signIn = async () => { if (await save.signIn('Your shows will be there on any device.')) toast('☁️ Saved on your account!'); if (!$('start').hidden) menu(); };
// 🎵 on an iPhone or iPad: fireworks along with music from another app (kept on this device, since it's about this device)
const MUSIC = 'fireworkNight.music'; try { snd.mix = iPhone() && localStorage.getItem(MUSIC) === '1'; } catch (e) { /* */ }
function music() {
  snd.mix = !snd.mix; loud(snd.mix); try { localStorage.setItem(MUSIC, snd.mix ? '1' : '0'); } catch (e) { /* */ } menu();
  if (snd.mix) box('<h2>🎵 Your own music</h2><p>Start a song in your music app, then come back here. It keeps playing while you set off fireworks!</p><p>Turn your <b>ringer on</b> to hear the booms too. With it off, you just hear your music.</p>', [['👍 Got it', null, 'go']]);
}
function menu() {
  const L = E.list(save.data); $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><h2>Firework Night</h2><p>Tap the sky to set off fireworks, then put on your own show!</p>
    <button class="wide go" data-do="go">🎆 ${show ? 'Keep going' : 'Play'}</button><button class="wide" data-do="auto">🎇 Watch a show</button><button class="wide" data-do="build">🧩 Build a show</button>${iPhone() ? `<button class="wide" data-do="music" aria-pressed="${snd.mix}">🎵 My own music: ${snd.mix ? 'on ✅' : 'off'}</button>` : ''}<button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your shows are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your shows</button>'}<a class="wide" href="../">🏠 All games</a></div>
    ${L.length ? `<div class="card"><h3>🎬 My shows</h3>${L.map(([k, v]) => { const s = E.decode(v.s); return `<div class="row show"><b>${SCENES[s.sc][1]} ${esc(E.showTitle(v))}<small>${about(s)}</small></b><button class="ic" data-open="${k}" aria-label="Watch ${esc(E.showTitle(v))}">▶️</button><button class="ic" data-ren="${k}" aria-label="Rename ${esc(E.showTitle(v))}">✏️</button><button class="ic" data-share="${k}" aria-label="Share ${esc(E.showTitle(v))}">📤</button><button class="ic" data-del="${k}" aria-label="Throw away ${esc(E.showTitle(v))}">🗑️</button></div>`; }).join('')}</div>` : ''}`;
}
$('start').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.do === 'music') { music(); return; } const d = b.dataset, v = save.data.shows[d.open || d.share || d.del || d.ren]; snd.wake();
  if (d.do === 'go') { sky.clear(); enter(); } if (d.do === 'learn') learn(); if (d.do === 'build') { sky.clear(); window.jgUsage?.start(); build(); } if (d.do === 'sign') signIn(); if (d.do === 'auto') run(E.readyMade(Date.now() % 1e9), true);
  if (d.do === 'how') box(`<h2>❓ How to play</h2><p>🎆 Tap the sky. A firework flies up and bursts right there!</p><p>Pick a kind, a color and a size at the bottom, or 🎲 for a surprise. Slide the row to see them all.</p><p>🔤 Words: type a name or a message and it bursts across the sky, one letter at a time.</p><p>📚 shows every kind there is.</p><p>💥 Finale: pick a big ending, and it goes off all by itself. 🤯 Mega finale fills the whole sky!</p><p>🌃 The picture at the top changes the place: a ball game, the beach, a castle, Chicago, Paris and more. You can change it while a show plays too.</p><p>🧩 Build a show: add groups of fireworks, words and a finale in order, and the timing is done for you. ✨ can suggest what comes next, or make a whole show to start from.</p><p>⏺️ Record your show, ⏹️ Stop, then watch it, add more to it, or 📤 send it to someone as a link. 💾 Keep it to give it a name, and ✏️ in My shows changes the name.</p>${iPhone() ? '<p>🎵 My own music: play fireworks along with a song from your music app.</p>' : ''}<p>No sound? Turn the volume up, and check 🔊 at the top.</p>`, [['👍 Got it', null, 'go']]);
  if (d.open) sure(() => { show = E.decode(v.s); kept = true; given = false; run(show); }); if (d.share) share(E.decode(v.s));
  if (d.ren) rename(d.ren);
  if (d.del) box(`<h2>Throw away ${esc(E.showTitle(v))}?</h2>`, [['Keep it', null, 'go'], ['🗑️ Throw away', () => { save.data.shows[d.del] = { x: Date.now() }; save.put(); menu(); }]]);
};
$('menu').onclick = () => { if (P) { coach.exit(); return; } if (rec) stopRec(); else { menu(); } };
$('mute').onclick = () => { snd.wake(); snd.hush(!snd.on); $('mute').textContent = snd.on ? '🔊' : '🔇'; };
// 🏞️ where the show is: any time, also while one is playing. The last one picked is remembered on this device.
const PLACE = 'fireworkNight.place', PLACE_ORDER = [...SCENES.keys()].sort((a, b) => (b >= 11) - (a >= 11) || a - b); let fav = null; try { const v = localStorage.getItem(PLACE); if (v != null && SCENES[+v]) fav = +v; } catch (e) { /* */ }   // (the places that aren't cities come first)
function places(then) {
  if (P) return; snd.wake(); const d = box(`<h2>Where is your show?</h2><div class="pls">${PLACE_ORDER.map((i) => [i, ...SCENES[i]]).map(([i, , e, n]) => `<button data-pl="${i}" aria-pressed="${sky.scene === i}"><img src="${placePic(i)}" alt="">${e} ${n}</button>`).join('')}</div>`, [['↩️ Back', null]]), was = d.onclick;
  d.onclick = (e) => { const p = e.target.closest('[data-pl]')?.dataset.pl; if (p == null) return was(e); fav = +p; try { localStorage.setItem(PLACE, p); } catch (x) { /* */ } sky.setScene(fav); if (playing) { playing.sh.sc = fav; if (show && playing.sh === show) show = { ...show, sc: fav }; } d.close(); bar(); then?.(); }; d.scrollTop = 0;
}
$('place').onclick = () => places(); $('showPlace').onclick = () => places();
addEventListener('beforeunload', (e) => { if (!kept || rec?.ev.length) e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (rec) stopRec(); snd.ac?.suspend?.().catch(() => {}); } else snd.ac?.resume?.().catch(() => {}); });
let rs = 0; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => sky.size(), 150); });

// ---- 🎓 learn to play ----
function learn() { finRow = false; coach ||= new window.JGCoach({ name: '🎆 Firework Night', avoid: '#tools', onExit: () => endLearn() }); sky.clear(); P = { s: 0, n: 0 }; kind = K.ball; color = ANY; size = 1; $('start').hidden = true; tools(); $('kinds').scrollLeft = 0; tip(); }
function endLearn(go) { P = null; coach.close(); kind = ANY; sky.clear(); tools(); go ? enter() : menu(); }
function tip(did) {
  if (!P) return; if (did === 'tap' && P.s === 0 && ++P.n >= 3) P.s = 1; else if (did === 'kind' && P.s === 1) P.s = 2; else if (did === 'tap' && P.s === 2) P.s = 3; else if (did === 'fin' && P.s === 3) { P.s = 4; setTimeout(() => tip(), 13500); coach.close(); return; }
  const T = [{ title: '🎆 Tap the sky!', body: '<p>A firework flies up and bursts where you tapped. Set off <b>3</b>.</p>' }, { title: '😀 Pick a kind', body: '<p>There are lots of kinds. Tap <b>Smiley</b>.</p>', point: `[data-kind="${K.smile}"]` }, { title: 'Now tap the sky', body: '<p>Watch for the smile!</p>' }, { title: '💥 The grand finale', body: '<p>Every show needs a big ending. Tap <b>Finale!</b></p>', point: '#fin' }];
  if (P.s === 1) document.querySelector(`[data-kind="${K.smile}"]`).scrollIntoView({ inline: 'center', block: 'nearest' });
  if (P.s < 4) coach.show({ key: 's' + P.s, step: `${P.s + 1}/4`, where: 'top', ...T[P.s] });
  else coach.done({ title: '🎉 Wow!', body: '<p>Tap ⏺️ <b>Record</b> to put on your own show. Then watch it, or send it to someone as a link!</p>', buttons: [['▶️ Play for real', () => endLearn(true)], ['🔁 Practice again', () => { coach.close(); learn(); }]] });
}

// ---- go ----
let last = performance.now(), idle = 0, auto = 1500;
function loop(t) {
  requestAnimationFrame(loop); const ms = t - last; if (ms < 7) return;
  if (!$('start').hidden && !playing) { auto -= ms; if (auto < 0) { auto = 1100 + Math.random() * 1700; const on = snd.on; snd.on = false; sky.fire([0, .08 + Math.random() * .84, .12 + Math.random() * .3, pick([0, 1, 2, 3, 4, 5, 6, 8, 10, 17, K.dahlia, K.pistil, K.brocade, K.spider, K.multi]), Math.floor(Math.random() * 9), 1]); snd.on = on; } }   // quiet ones behind the menu
  idle = sky.busy || sky.smoke.length ? 0 : idle + 1; if (idle > 90 && idle % 8) return; last = t; sky.frame(Math.min(ms, 50));   // the empty sky only shimmers
  if (rec) { const s = rec.t0 == null ? 0 : sky.t - rec.t0; $('title').textContent = `🔴 ${clock(s)}`; if (s > E.MAX_MS) stopRec(); } else if ($('title').textContent) $('title').textContent = '';
  if (playing && sky.t > playing.end) endPlay();
}
sky.setScene(fav ?? Math.floor(Math.random() * SCENES.length)); tools(); menu(); requestAnimationFrame(loop);
document.fonts?.load('700 100px Fredoka').catch(() => {});
// a show someone sent: it's all in the link
function fromLink() {
  if (!location.hash) return; const s = E.decode(new URLSearchParams(location.hash.slice(1)).get('show') || ''); history.replaceState(null, '', location.pathname + location.search); if (!s) { toast('That show link didn’t work.'); return; }
  box(`<div style="font-size:54px">🎁</div><h2>Someone made you a fireworks show!</h2><p>${about(s)} · turn your sound up</p>`, [['▶️ Watch it', () => { show = s; kept = given = true; run(s); }, 'go'], ['Not now', null]]);
}
fromLink(); addEventListener('hashchange', fromLink);
window.__fw = { sky, E };
