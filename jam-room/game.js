// 🎹 Jam Room: the screens. Notes, tunes and song links are in engine.js; the sounds in sound.js.
import { CHORDS, DRUMS, BEATS, lessons, fromSong, MAX_MS, MAX_NOTES, MAX_SONGS, clean, encode, decode, kindOf, keyOf, chordOn, VOICES, BOWS, bowed, bowMidi, isBow, isOff, OFF, ELEC, plain, pitches, SLOW, FAST, bpmOf, msOf, empty, merge, list } from './engine.js';
import { play as sound, wake, warm, rest } from './sound.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const $ = (id) => document.getElementById(id), HUE = ['#e03131', '#f76707', '#f59f00', '#37b24d', '#1098ad', '#1c7ed6', '#7048e8', '#e64980'];
const KINDS = [['piano', '🎹', 'Piano'], ['strings', '🎻', 'Strings'], ['guitar', '🎸', 'Guitar'], ['drums', '🥁', 'Drums'], ['bells', '🔔', 'Bells']];
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24], NAMES = 'CDEFGAB';
let kind = 'piano', oct = 0, chord = 0, beat = 'Off', beatT = 0, step = 0, tune = null, at = 0;
let voice = 0, mix = null, section = 0, amp = false, chords = '', bpm = 0, showBeat = false;   // the piano's sound and the ➕ sound mixed in (of VOICES), who plays the strings (of BOWS), ⚡ electric guitar, one-finger chords ('', fit, happy, sad) and the beat's speed (0: its own)
let song = [], rec = null, playing = null, kept = true, practice = null, coach = null;   // rec = { t0, notes, over }
const save = smallSave({ game: 'jam_room', key: 'jamRoom.v1', empty, merge, changed: () => { if (!$('start').hidden) menu(); } });
function toast(t, ms = 1900) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), ms); }
function box(html, btns) {
  const d = $('dlg'); d.innerHTML = html + btns.map(([t, , c], k) => `<button class="wide ${c || ''}" data-k="${k}">${t}</button>`).join('');
  d.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k != null) { d.close(); btns[k][1]?.(); } }; if (!d.open) d.showModal();
}

// ---- playing a sound (from a tap, a beat or a saved song) ----
function lit(c) { c = plain(c); const k = keyOf(c) ?? c; for (const el of document.querySelectorAll(`#inst [data-c="${k}"]`)) { el.classList.add('hit'); clearTimeout(el.hitT); el.hitT = setTimeout(() => el.classList.remove('hit'), 170); }
  if (c >= 40 && c < 50) document.querySelectorAll('#inst .str').forEach((s, i) => setTimeout(() => { s.classList.add('hit'); setTimeout(() => s.classList.remove('hit'), 350); }, i * 22)); }
// Bowed sounds go on until let go: hit() gives back a function for that (null when nothing is held).
// sounds: what one tap plays, all at the same moment
function hit(sounds, from = 'tap', wait = 0) {
  const soft = sounds.length > 3 ? .6 : sounds.length > 1 ? .75 : 1, held = sounds.map((c) => [c, sound(c, wait, soft)]).filter((x) => x[1]);
  if (rec && from !== 'song') {
    if (rec.t0 == null) { rec.t0 = performance.now(); if (rec.over.length) run(rec.over, false); }
    const t = performance.now() - rec.t0 + wait; if (t < MAX_MS && rec.notes.length + rec.over.length + sounds.length <= MAX_NOTES) for (const c of sounds) rec.notes.push([t, c]); else stopRec('That’s as long as a song can be!');
  }
  for (const c of sounds) lit(c);
  return held.length ? () => { const r = rec; for (const [c, off] of held) { off(); if (r?.t0 != null && r.notes.length + r.over.length < MAX_NOTES) r.notes.push([performance.now() - r.t0, c + OFF]); } } : null;
}
function tap(c) {
  let all = [c], ps = pitches(c); if (c < 25 && chords) { const h = chordOn(c, chords); ps = h.keys; $('title').textContent = `🎶 ${h.name}`; }
  if (c < 25) all = ps.map((k) => k + VOICES[voice][2]); if (kind === 'guitar' && amp) all = [c + ELEC]; if (kind === 'strings') all = bowed(section, bowMidi(c));
  if (mix != null) all = [...new Set([...all, ...ps.map((k) => k + VOICES[mix][2])])];   // ➕ the same notes in a second sound, at the same moment
  const off = hit(all);
  if (tune && c === tune[2][at]) { at++; if (at >= tune[2].length) { toast(`🎉 You played ${tune[1]}!`, 3000); at = 0; } marks(); }
  if (practice) tips(c); return off;
}

// ---- drawing the instruments ----
const small = () => innerWidth < 760;
function draw() {
  const picks = !practice;
  $('tabs').innerHTML = KINDS.map(([k, e, n]) => `<button class="tab${k === kind ? ' on' : ''}" data-kind="${k}" aria-pressed="${k === kind}"><span>${e}</span>${n}</button>`).join('');
  let x = '';
  if (kind === 'piano' && picks) {
    if (small() && !tune) x += `<button class="chip" data-x="oct">${oct ? '◀️ Low' : 'High ▶️'}</button>`;
    x += `<button class="chip${chords ? ' on' : ''}" data-x="chords">🎶 ${chords ? { fit: 'Chords', happy: 'Happy chords', sad: 'Sad chords' }[chords] : 'Chords'}</button><button class="chip${voice ? ' on' : ''}" data-x="voice">${VOICES[voice][1]} ${voice ? VOICES[voice][0] : 'Sound'}</button>`;
  }
  if (kind === 'strings') x += BOWS.map(([n], i) => `<button class="chip${i === section ? ' on' : ''}" data-bow="${i}">${n}</button>`).join('');
  if (kind === 'guitar') x += ['🎸 Acoustic', '⚡ Electric'].map((n, i) => `<button class="chip${+amp === i ? ' on' : ''}" data-amp="${i}">${n}</button>`).join('');
  if (picks && kind !== 'drums') x += `<button class="chip${mix != null ? ' on' : ''}" data-x="mix">➕ ${mix != null ? `${VOICES[mix][1]} ${VOICES[mix][0]}` : 'Mix a sound in'}</button>`;
  x += `<button class="chip${tune ? ' on' : ''}" data-x="tune">${tune ? `${tune[0]} ${tune[1]} ✖️` : kind === 'drums' ? '💡 Follow a beat' : '💡 Follow a song'}</button>${tune ? '<span id="far"></span>' : ''}`;
  $('extra').innerHTML = x; $('inst').innerHTML = instrument(kind); if (!chords) $('title').textContent = '🎹 Jam Room'; marks(); bar();
}
function instrument(k) {
  const tn = tune && k === kind ? tune[2] : null;
  if (k === 'piano') {
    const top = tn ? Math.max(...tn) : 0, from = small() ? (tn ? (Math.min(...tn) >= 12 ? 7 : 0) : oct * 7) : 0, ws = WHITE.slice(from, small() ? from + (tn && !from && top > 12 ? (top > 17 ? 15 : 10) : 8) : 15), w = 100 / ws.length;
    return `<div class="keys">${ws.map((c, i) => `<div class="wk" data-c="${c}" style="--k:${HUE[(from + i) % 7]}"><b>${NAMES[(from + i) % 7]}</b></div>`).join('')}${ws.slice(0, -1).map((c, i) => (ws[i + 1] - c === 2 ? `<div class="bk" data-c="${c + 1}" style="left:${w * (i + 1) - w * .3}%;width:${w * .6}%"></div>` : '')).join('')}</div>`;
  }
  // four strings, the highest on top. Each spot is one step up from the one before, like on a real violin; the first is the open string.
  if (k === 'strings') return `<div class="vln">${BOWS[section][2].map((o, s) => `<div class="vs4" style="--h:${2 + s * 1.6}px">${[0, 1, 2, 3, 4, 5, 6].map((u) => { const m = o + u, w = WHITE.indexOf(m % 12); return `<div class="vn${w < 0 ? ' sh' : ''}" data-c="${m + BOWS[section][1]}"${w < 0 ? '' : ` style="--k:${HUE[w]}"`}><b>${w < 0 ? '' : NAMES[w]}</b></div>`; }).join('')}</div>`).join('')}</div>`;
  if (k === 'guitar') return `<div class="gtr${amp ? ' amp' : ''}"><div class="chords">${CHORDS.map(([n], i) => `<div class="chord${i === chord ? ' on' : ''}" data-c="${40 + i}" style="--k:${HUE[i]}">${n}</div>`).join('')}</div><div class="strings">${tn ? '' : '<i>Tap a color to strum. Slide on the strings to pluck.</i>'}${[0, 1, 2, 3, 4, 5].map((s) => `<div class="str" data-c="${50 + chord * 6 + s}" style="--h:${7 - s}px"></div>`).join('')}</div></div>`;
  if (k === 'drums') return `<div class="drums">${DRUMS.map(([n, e], i) => `<div class="drum" data-c="${90 + i}" style="--k:${HUE[i]}"><b>${e}</b>${n}</div>`).join('')}</div>`;
  return `<div class="bells">${[0, 1, 2, 3, ...(tn?.includes(33) ? [8] : []), 4, 5, ...(tn?.includes(34) ? [9] : []), 6, 7].map((i, j) => `<div class="bell" data-c="${25 + i}" style="--k:${i > 7 ? '#495057' : HUE[i]};height:${100 - j * 5}%">${i === 8 ? 'F♯' : i === 9 ? 'B♭' : NAMES[i % 7]}</div>`).join('')}</div>`;
}
function marks() { for (const el of document.querySelectorAll('#inst .next')) el.classList.remove('next'); if (!tune) return; document.querySelector(`#inst [data-c="${tune[2][at]}"]`)?.classList.add('next'); if ($('far')) $('far').textContent = `${at} of ${tune[2].length}`; }
function bar() {
  $('rec').innerHTML = rec ? '<span>⏹️</span>Stop' : '<span>⏺️</span>Record'; $('rec').classList.toggle('on', !!rec);
  $('play').innerHTML = playing && !rec ? '<span>⏹️</span>Stop' : '<span>▶️</span>Play'; $('play').disabled = !song.length || !!rec;
  $('beat').innerHTML = `<span>🪩</span>${beat === 'Off' ? 'Beat' : beat}`; $('beat').style.background = beat === 'Off' ? '' : '#c2255c'; $('beat').setAttribute('aria-expanded', showBeat); $('beats').hidden = !showBeat;
  if (showBeat) { const v = speed(); $('beats').innerHTML = `<div class="bs">${Object.keys(BEATS).map((b) => `<button class="chip${b === beat ? ' on' : ''}" data-b="${b}">${b === 'Off' ? '🔇 Off' : b}</button>`).join('')}</div><div class="sp"><button class="ic" data-s="-5" aria-label="Slower">🐢</button><input type="range" id="bpm" min="${SLOW}" max="${FAST}" value="${v}" aria-label="Speed"><button class="ic" data-s="5" aria-label="Faster">🐇</button><b id="bpmN">${v}</b></div>`; }
  $('clear').disabled = !song.length || !!rec; $('share').hidden = $('keep').hidden = !song.length || !!rec;
}
$('tabs').onclick = (e) => { const k = e.target.closest('[data-kind]')?.dataset.kind; if (!k) return; if (k !== kind) tune = null; letGo(); kind = k; ready(); draw(); if (practice) tips('tab'); };
$('extra').onclick = (e) => {
  const w = e.target.closest('[data-bow]')?.dataset.bow; if (w != null && +w !== section) { letGo(); section = +w; tune = null; ready(); draw(); }
  const a = e.target.closest('[data-amp]')?.dataset.amp; if (a != null) { amp = a === '1'; ready(); draw(); }
  const x = e.target.closest('[data-x]')?.dataset.x;
  if (x === 'oct') { oct = oct ? 0 : 1; if (oct) tune = null; draw(); }
  if (x === 'mix') pickSound(true);
  if (x === 'chords') { const set = (m) => () => { chords = m; draw(); }; box('<h2>🎶 One-finger chords</h2><p>Tap one key and hear three notes that go together.</p>', [['🙂 Chords that fit together', set('fit'), 'go'], ['😊 Happy chords (major)', set('happy')], ['😢 Sad chords (minor)', set('sad')], ['1️⃣ Off: just one note', set('')]]); }
  if (x === 'voice') pickSound(false);
  if (x === 'tune') { if (tune) { tune = null; draw(); return; } { const go = (t) => () => { tune = kind === 'strings' ? [t[0], t[1], t[2].map((k) => { let m = k + BOWS[section][3]; if (m < BOWS[section][2][3]) m += 12; return m + BOWS[section][1]; })] : t; at = 0; oct = 0; draw(); }, own = [...(song.length ? [['🎵', 'My song now', song]] : []), ...list(save.data).map(([, v]) => ['🎵', `My Song ${v.n}`, decode(v.s)])].map(([e, n, s]) => [e, n, fromSong(s, kind)]).filter((t) => t[2].length >= 4); box(`<h2>💡 Follow a ${kind === 'drums' ? 'beat' : 'song'}</h2><p>Play the one with the 👇. Go as slow as you like!</p>`, [...lessons(kind).map((t) => [`${t[0]} ${t[1]}`, go(t)]), ...own.map((t) => [`${t[0]} ${t[1]}`, go(t)]), ['↩️ Back', null]]); } }
};
// the piano's own sound, or (second) the sound mixed in with whatever is played: both come out of every note as one
function pickSound(second) {
  const own = kind === 'piano' ? voice : -1, name = kind === 'piano' ? VOICES[voice][0] : kind === 'strings' ? BOWS[section][0] : kind === 'guitar' && amp ? 'Electric guitar' : kind[0].toUpperCase() + kind.slice(1), is = () => (second ? mix : voice);
  const html = () => `<h2>${second ? '➕ Mix a sound in' : '🎚️ Piano sound'}</h2><p>${second ? `Every note plays <b>${name}</b> and this one together, as one new sound!` : 'What should the keys sound like?'}</p><div class="vs">${VOICES.map(([n, e], i) => (second && i === own ? '' : `<button data-v="${i}" aria-pressed="${is() === i}"><span>${e}</span>${n}</button>`)).join('')}</div>`;
  box(html(), [['👍 Done', null, 'go'], ...(second ? [['✖️ No mix', () => { mix = null; draw(); }]] : [])]); const d = $('dlg'), was = d.onclick;
  d.onclick = (e) => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (v == null) return was(e);
    if (second) mix = +v; else { voice = +v; if (mix === voice) mix = null; } ready();
    const lead = kind === 'strings' ? bowed(section, BOWS[section][3] + 12) : kind === 'guitar' ? [amp ? 40 + ELEC : 40] : kind === 'bells' ? [25] : [12 + VOICES[voice][2]], ps = kind === 'guitar' ? pitches(40) : [12];   // hear it
    const off = [...lead, ...(mix != null ? ps.map((k) => k + VOICES[mix][2]) : [])].map((c) => sound(c, 0, .75)); setTimeout(() => off.forEach((f) => f?.()), 700);
    d.querySelector('.vs').outerHTML = html().split('</p>')[1]; draw();
  };
}
function ready() {   // make the sounds that are about to be needed
  if (mix != null) warm('piano', VOICES[mix][2]); if (kind === 'strings') warm('strings', [...new Set(BOWS[section][2].flatMap((o) => [0, 1, 2, 3, 4, 5, 6].flatMap((u) => bowed(section, o + u))))]); else warm(kind, kind === 'piano' ? VOICES[voice][2] : kind === 'guitar' && amp ? 1 : 0);
}
// fingers: each one plays what it lands on, and sliding plays the next thing it reaches
const fingers = new Map(), bows = new Map();   // bows: what each finger (or key) is holding
function lift(id) { bows.get(id)?.(); bows.delete(id); }
function letGo() { for (const id of [...bows.keys()]) lift(id); }
function touch(e, down) {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('#inst [data-c]'), c = el ? +el.dataset.c : null;
  if (c === fingers.get(e.pointerId)) return;
  lift(e.pointerId); fingers.set(e.pointerId, c); if (c == null) return;
  const k = c >= 40 && c < 50; if (k && !down) return;   // chords strum on a tap; sliding is for keys, strings, bells and drums
  if (k && chord !== c - 40) { chord = c - 40; document.querySelectorAll('.chord').forEach((b, i) => b.classList.toggle('on', i === chord)); document.querySelectorAll('.str').forEach((s, i) => { s.dataset.c = 50 + chord * 6 + i; }); }
  const off = tap(c); if (off) { el.classList.add('bowing'); bows.set(e.pointerId, () => { el.classList.remove('bowing'); off(); }); }
}
$('inst').addEventListener('pointerdown', (e) => { e.preventDefault(); wake(); fingers.delete(e.pointerId); try { e.target.releasePointerCapture?.(e.pointerId); } catch (x) { /* */ } touch(e, true); if (!fingers.has(e.pointerId)) fingers.set(e.pointerId, null); });
addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) touch(e, false); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { fingers.delete(e.pointerId); lift(e.pointerId); });
$('inst').addEventListener('contextmenu', (e) => e.preventDefault());
const KEYS = { piano: 'awsedftgyhujk', drums: 'asdfghjk', bells: 'asdfghjk', guitar: 'asdfgh', strings: '1234qwerasdfzxcv' };   // with a real keyboard
addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !$('start').hidden || document.querySelector('dialog[open]')) return; const i = KEYS[kind].indexOf(e.key.toLowerCase()); if (i < 0) return; const c = kind === 'strings' ? +document.querySelectorAll('.vn:not(.sh)')[i].dataset.c : { piano: 0, drums: 90, bells: 25, guitar: 40 }[kind] + i, off = tap(c); if (off) { lift(e.code); bows.set(e.code, off); } });
addEventListener('keyup', (e) => lift(e.code)); addEventListener('blur', letGo);
let wasSmall = small(); addEventListener('resize', () => { if (small() !== wasSmall) { wasSmall = small(); draw(); } });

// ---- beat, record, play ----
// The timer only gets each step ready a moment early; the sound itself starts exactly on time.
const speed = () => bpm || (beat === 'Off' ? 115 : bpmOf(beat)), EARLY = 60;
function setBeat(b) {
  beat = b; clearTimeout(beatT); step = 0; const B = BEATS[b]; let due = performance.now();
  if (B) { const go = () => { const now = performance.now(); if (due < now - 200) due = now; if (B.steps[step].length) hit(B.steps[step], 'beat', Math.max(0, due - now)); step = (step + 1) % B.steps.length; due += msOf(speed()); beatT = setTimeout(go, Math.max(0, due - performance.now() - EARLY)); }; go(); } bar();
}
$('beat').onclick = () => { wake(); warm('drums'); showBeat = !showBeat; if (showBeat && beat === 'Off') setBeat('Rock'); else bar(); };
function setSpeed(v) { bpm = Math.min(FAST, Math.max(SLOW, v)); $('bpm').value = bpm; $('bpmN').textContent = bpm; }
$('beats').onclick = (e) => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.b) { setBeat(d.b); } if (d.s) setSpeed(speed() + +d.s); };
$('beats').addEventListener('input', (e) => { if (e.target.id === 'bpm') setSpeed(+e.target.value); });
function run(notes, main = true) {
  stopPlay(); const t0 = performance.now(), p = { i: 0, held: new Map() }; playing = p;
  p.t = setInterval(() => { const now = performance.now() - t0; while (p.i < notes.length && notes[p.i][0] <= now) { const c = notes[p.i++][1]; if (isOff(c)) { p.held.get(c - OFF)?.(); p.held.delete(c - OFF); continue; } const off = sound(c, 0, .8); if (off) { p.held.get(c)?.(); p.held.set(c, off); } lit(c); } if (p.i >= notes.length) { stopPlay(); if (main) bar(); } }, 8); bar();
}
function stopPlay() { clearInterval(playing?.t); playing?.held.forEach((off) => off()); playing = null; }
$('play').onclick = () => { if (playing) { stopPlay(); bar(); return; } setBeat('Off'); wake(); run(song); };
function startRec(over) { stopPlay(); showBeat = false; rec = { t0: null, notes: [], over }; tune = null; draw(); if (beat !== 'Off') setBeat(beat); toast(over.length ? '⏺️ Ready! Play a note.' : '⏺️ Ready! Play a note.', 2400); if (practice) tips('rec'); }
function stopRec(why) {
  letGo();
  const r = rec; rec = null; stopPlay(); if (beat !== 'Off') setBeat('Off');
  if (r?.notes.length) { song = clean([...r.over, ...r.notes]); kept = false; toast(why || '👏 Got it! Tap ▶️ to hear it.'); } bar(); if (practice) tips('stop');
}
$('rec').onclick = () => {
  if (rec) return stopRec(); wake();
  if (!song.length || practice) return startRec([]);
  box('<h2>⏺️ Record</h2>', [['➕ Add on top of my song', () => startRec(song), 'go'], ['🆕 Start a new song', () => (kept ? startRec([]) : sure(() => startRec([])))], ['↩️ Back', null]]);
};
const sure = (go) => box('<h2>Your song isn’t saved!</h2><p>Lose it and go on?</p>', [['💾 Save it first', () => { keep(); go(); }, 'go'], ['🗑️ Yes, lose it', go], ['↩️ Back', null]]);
$('clear').onclick = () => { const go = () => { stopPlay(); song = []; kept = true; bar(); }; kept ? go() : sure(go); };
function keep() {
  const s = encode(song), old = list(save.data); if (old.some(([, v]) => v.s === s)) { kept = true; toast('💾 Already saved!'); return true; }
  if (old.length >= MAX_SONGS) { toast(`You have ${MAX_SONGS} songs. Throw one away first.`, 3000); return false; }
  save.data.songs['s' + Date.now().toString(36)] = { n: Math.max(0, ...old.map(([, v]) => v.n)) + 1, s, t: Date.now() }; save.put(); kept = true; toast('💾 Saved in ☰ My songs!'); return true;
}
$('keep').onclick = async () => { if (keep() && !save.user() && !practice) box('<h2>💾 Saved on this device</h2><p>Sign in to keep your songs on every device.</p>', [['🔑 Sign in', async () => { if (await save.signIn('Your songs will be there on any device.')) toast('☁️ Saved on your account!'); }, 'go'], ['Not now', null]]); };
async function share(s) {
  const url = new URL('./', location.href); url.search = ''; url.hash = 'song=' + s;
  try { if (navigator.share) await navigator.share({ title: 'Jam Room', text: 'Listen to my song!', url: url.href }); else { await navigator.clipboard.writeText(url.href); toast('🔗 Link copied!'); } } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t share just now.'); }
}
$('share').onclick = () => share(encode(song));

// ---- start screen ----
function enter() { wake(); for (const k of ['drums', 'bells', 'guitar', 'piano'].filter((k) => k !== kind)) warm(k); ready(); $('start').hidden = true; window.jgUsage?.start(); draw(); }
function menu() {
  const L = list(save.data);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div style="font-size:54px">🎹🎻🎸🥁</div><h2>Jam Room</h2><p>Tap to play anything you like, then record your own song!</p>
    <button class="wide go" data-do="go">▶️ ${song.length ? 'Keep playing' : 'Play'}</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your songs are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your songs</button>'}<a class="wide" href="../">🏠 All games</a></div>
    ${L.length ? `<div class="card"><h3>🎵 My songs</h3>${L.map(([k, v]) => `<div class="song"><b>${icons(decode(v.s))} Song ${v.n}</b><button class="ic" data-open="${k}" aria-label="Open song ${v.n}">▶️</button><button class="ic" data-share="${k}" aria-label="Share song ${v.n}">📤</button><button class="ic" data-del="${k}" aria-label="Throw away song ${v.n}">🗑️</button></div>`).join('')}</div>` : ''}`;
}
const icons = (s) => KINDS.filter(([k]) => s.some(([, c]) => kindOf(c) === k)).map(([, e]) => e).join('');
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, v = save.data.songs[d.open || d.share || d.del];
  if (d.do === 'go') enter();
  if (d.do === 'learn') { if (kept) learn(); else sure(learn); }
  if (d.do === 'sign' && await save.signIn('Your songs will be there on any device.')) menu();
  if (d.do === 'how') box('<h2>❓ How to play</h2><p>🎹 Pick an instrument and tap. Slide to play lots of notes!</p><p>⏺️ Record, then ⏹️ Stop. ▶️ plays it back.</p><p>➕ Record again to add another instrument on top.</p><p>💡 Follow a song shows what to play next, on any instrument. Record your own song and others can learn it too!</p><p>🎶 Chords: one key plays three notes that fit. 🎚️ The sound button changes the piano into an organ, a music box and more. ⚡ makes the guitar electric.</p><p>🎻 On the strings, hold your finger down to keep the bow going, and slide to the next note.</p><p>➕ Mix a sound in: every note plays two sounds as one, like piano and violin.</p><p>🪩 turns on a beat. 🐢 and 🐇 change its speed. 📤 sends your song to a friend.</p><p>No sound? Turn the volume up.</p>', [['👍 Got it', null, 'go']]);
  if (d.open) { const go = () => { song = decode(v.s); kept = true; enter(); run(song); }; kept ? go() : sure(go); }
  if (d.share) share(v.s);
  if (d.del) box(`<h2>Throw away Song ${v.n}?</h2>`, [['Keep it', null, 'go'], ['🗑️ Throw away', () => { save.data.songs[d.del] = { x: Date.now() }; save.put(); menu(); }]]);
};
$('back').onclick = () => { if (practice) { coach.exit(); return; } letGo(); if (rec) stopRec(); stopPlay(); setBeat('Off'); showBeat = false; bar(); menu(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); if (rec) stopRec(); stopPlay(); if (beat !== 'Off') setBeat('Off'); bar(); rest(); } else if ($('start').hidden) wake(); });
addEventListener('beforeunload', (e) => { if (!kept && !practice) e.preventDefault(); });

// ---- 🎓 learn to play ----
function endLearn(go) { practice = null; if (rec) { rec = null; } stopPlay(); song = []; kept = true; coach.close(); go ? enter() : menu(); }
function learn() { coach ||= new window.JGCoach({ name: '🎹 Jam Room', avoid: '#inst, #bar', onExit: () => endLearn() }); practice = { s: 0, n: 0 }; song = []; kept = true; kind = 'piano'; voice = 0; mix = null; amp = false; chords = ''; showBeat = false; tune = null; oct = 0; $('start').hidden = true; warm('piano'); draw(); tips(); }
function tips(did) {
  const P = practice; if (typeof did === 'number') P.n++;
  if (P.s === 0 && P.n >= 4) { P.s = 1; P.n = 0; } else if (P.s === 1 && did === 'tab' && kind === 'drums') { P.s = 2; P.n = 0; } else if (P.s === 2 && did === 'rec') { P.s = 3; P.n = 0; } else if (P.s === 3 && did === 'stop') P.s = P.n ? 4 : 2;
  const T = [{ title: '🎹 Play the piano', body: '<p>Tap the keys! You can slide your finger too.</p>', point: '#inst' }, { title: '🥁 Try the drums', body: '<p>You can change instruments any time. Tap <b>Drums</b>.</p>', point: '[data-kind="drums"]' },
    { title: '⏺️ Record a song', body: '<p>Tap <b>Record</b>. It starts with your first note.</p>', point: '#rec' }, { title: '🎶 Play the drums!', body: '<p>Play whatever you like, then tap <b>Stop</b>.</p>', point: P.n > 3 ? '#rec' : '#inst' }];
  if (P.s < 4) coach.show({ key: P.s + (P.n > 3 ? 'b' : 'a'), ...T[P.s] });
  else coach.done({ title: '🎉 You made a song!', body: '<p>Tap ▶️ to hear a song, or ⏺️ again to add another instrument on top. 📤 sends it to a friend.</p>', buttons: [['▶️ Play for real', () => endLearn(true)], ['🔁 Practice again', learn]] });
}

draw(); menu();
// a song someone sent: it's all in the link
function fromLink() { const s = decode(new URLSearchParams(location.hash.slice(1)).get('song') || ''); if (!location.hash) return; history.replaceState(null, '', location.pathname + location.search); if (!s) { toast('That song link didn’t work.'); return; }
  box(`<div style="font-size:54px">🎁</div><h2>Someone sent you a song!</h2><p style="font-size:34px">${icons(s)}</p>`, [['▶️ Listen', () => { song = s; kept = true; enter(); run(song); }, 'go'], ['Not now', null]]); }
fromLink(); addEventListener('hashchange', fromLink);
