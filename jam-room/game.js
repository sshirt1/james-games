// 🎹 Jam Room: the screens. Notes, tunes and song links are in engine.js; the sounds in sound.js.
import { CHORDS, DRUMS, BEATS, lessons, fromSong, MAX_MS, MAX_NOTES, MAX_SONGS, clean, toBells, encode, decode, kindOf, keyOf, chordOn, VOICES, BOWS, bowed, bowMidi, isBow, isOff, OFF, ELEC, plain, pitches, SLOW, FAST, bpmOf, msOf, empty, merge, list } from './engine.js';
import { play as sound, wake, warm, rest } from './sound.js';
import { sniff, readMidi, lineOf, fitKeys, blacks, partsOf, packTune, openTune, nameOf, cleanName, emptyTunes, mergeTunes, listTunes, MAX_FILE, MAX_TUNES, MAX_LINE, NAME_LEN } from './midi.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const $ = (id) => document.getElementById(id), HUE = ['#e03131', '#f76707', '#f59f00', '#37b24d', '#1098ad', '#1c7ed6', '#7048e8', '#e64980'];
const KINDS = [['piano', '🎹', 'Piano'], ['strings', '🎻', 'Strings'], ['guitar', '🎸', 'Guitar'], ['drums', '🥁', 'Drums'], ['bells', '🔔', 'Bells']];
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24], NAMES = 'CDEFGAB';
let kind = 'piano', oct = 0, chord = 0, beat = 'Off', beatT = 0, step = 0, tune = null, at = 0;
let voice = 0, mix = null, section = 0, amp = false, chords = '', bpm = 0, showBeat = false;   // the piano's sound and the ➕ sound mixed in (of VOICES), who plays the strings (of BOWS), ⚡ electric guitar, one-finger chords ('', fit, happy, sad) and the beat's speed (0: its own)
let song = [], rec = null, playing = null, kept = true, practice = null, coach = null;   // rec = { t0, notes, over }
const save = smallSave({ game: 'jam_room', key: 'jamRoom.v1', empty, merge, changed: () => { if (!$('start').hidden) menu(); } });
// ➕ songs added from a file: their own row on the account, seen only by the player (no links, no sharing: many belong to someone)
const added = smallSave({ game: 'jam_room_songs', key: 'jamRoom.songs.v1', empty: emptyTunes, merge: mergeTunes, changed: () => { if (!$('start').hidden) menu(); } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), ADDED = ['piano', 'strings', 'bells'];   // what can play them
let slow = .75, again = false, whole = false;   // 👂 how fast to hear it, 🔁 the same part over and over, 🎵 the whole song instead of short parts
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
  if (playing?.hear) stopPlay();   // my turn
  let all = [c], ps = pitches(c); if (c < 25 && chords) { const h = chordOn(c, chords); ps = h.keys; $('title').textContent = `🎶 ${h.name}`; }
  if (c < 25) all = ps.map((k) => k + VOICES[voice][2]); if (kind === 'guitar' && amp) all = [c + ELEC]; if (kind === 'strings') all = bowed(section, bowMidi(c));
  if (mix != null) all = [...new Set([...all, ...ps.map((k) => k + VOICES[mix][2])])];   // ➕ the same notes in a second sound, at the same moment
  const off = hit(all);
  if (tune && c === tune[2][at]) { at++; const P = whole ? null : tune[3]?.parts, i = P ? P.indexOf(at) : -1, end = at >= tune[2].length; if (P && again && (end || i > 0)) { at = P[(end ? P.length : i) - 1]; toast('👏 Again!', 1100); } else if (end) { toast(`🎉 You played ${tune[1]}!`, 3000); at = 0; } else if (i > 0) toast(`👏 Now part ${i + 1}!`, 1300); marks(); if (tune[3]) strip(); }
  if (practice) tips(c); return off;
}

// ---- drawing the instruments ----
const small = () => innerWidth < 760;
function draw() {
  const picks = !practice;
  $('tabs').innerHTML = KINDS.map(([k, e, n]) => `<button class="tab${k === kind ? ' on' : ''}" data-kind="${k}" aria-pressed="${k === kind}"><span>${e}</span>${n}</button>`).join('');
  let x = '';
  if (kind === 'piano' && picks && !(tune?.[3] && small())) {
    if (small() && !tune) x += `<button class="chip" data-x="oct">${oct ? '◀️ Low' : 'High ▶️'}</button>`;
    x += `<button class="chip${chords ? ' on' : ''}" data-x="chords">🎶 ${chords ? { fit: 'Chords', happy: 'Happy chords', sad: 'Sad chords' }[chords] : 'Chords'}</button><button class="chip${voice ? ' on' : ''}" data-x="voice">${VOICES[voice][1]} ${voice ? VOICES[voice][0] : 'Sound'}</button>`;
  }
  if (kind === 'strings') x += BOWS.map(([n], i) => `<button class="chip${i === section ? ' on' : ''}" data-bow="${i}">${n}</button>`).join('');
  if (kind === 'guitar') x += ['🎸 Acoustic', '⚡ Electric'].map((n, i) => `<button class="chip${+amp === i ? ' on' : ''}" data-amp="${i}">${n}</button>`).join('');
  if (picks && kind !== 'drums' && !(tune?.[3] && small())) x += `<button class="chip${mix != null ? ' on' : ''}" data-x="mix">➕ ${mix != null ? `${VOICES[mix][1]} ${VOICES[mix][0]}` : 'Mix a sound in'}</button>`;
  x += `<button class="chip${tune ? ' on' : ''}" data-x="tune">${tune ? `<span class="nm">${tune[0]} ${esc(tune[1])}</span> ✖️` : kind === 'drums' ? '💡 Follow a beat' : '💡 Follow a song'}</button>${tune?.[3] ? `<button class="chip" data-x="whole">${whole ? '🧩 Short parts' : '🎵 Whole song'}</button>` : tune ? '<span id="far"></span>' : ''}`;
  $('extra').innerHTML = x; $('inst').innerHTML = instrument(kind); if (!chords) $('title').textContent = '🎹 Jam Room'; marks(); bar(); strip();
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
$('tabs').onclick = (e) => { const k = e.target.closest('[data-kind]')?.dataset.kind; if (!k) return; if (k !== kind) tune = null; letGo(); if (playing?.hear) stopPlay(); kind = k; ready(); draw(); if (practice) tips('tab'); };
$('extra').onclick = (e) => {
  const w = e.target.closest('[data-bow]')?.dataset.bow; if (w != null && +w !== section) { letGo(); if (playing?.hear) stopPlay(); section = +w; tune = null; ready(); draw(); }
  const a = e.target.closest('[data-amp]')?.dataset.amp; if (a != null) { amp = a === '1'; ready(); draw(); }
  const x = e.target.closest('[data-x]')?.dataset.x;
  if (x === 'oct') { oct = oct ? 0 : 1; if (oct) tune = null; draw(); }
  if (x === 'whole') { if (playing?.hear) stopPlay(); whole = !whole; if (whole) at = 0; draw(); toast(whole ? '🎵 The whole song, start to finish' : '🧩 One short part at a time', 1700); }
  if (x === 'mix') pickSound(true);
  if (x === 'chords') { const set = (m) => () => { chords = m; draw(); }; box('<h2>🎶 One-finger chords</h2><p>Tap one key and hear three notes that go together.</p>', [['🙂 Chords that fit together', set('fit'), 'go'], ['😊 Happy chords (major)', set('happy')], ['😢 Sad chords (minor)', set('sad')], ['1️⃣ Off: just one note', set('')]]); }
  if (x === 'voice') pickSound(false);
  if (x === 'tune') { if (tune) { if (playing?.hear) stopPlay(); tune = null; draw(); return; } { const go = (t) => () => { tune = kind === 'strings' ? [t[0], t[1], toBow(t[2])] : t; at = 0; oct = 0; draw(); }, mine = ADDED.includes(kind) ? listTunes(added.data) : [], own = [...(song.length ? [['🎵', 'My song now', song]] : []), ...list(save.data).map(([, v]) => ['🎵', `My Song ${v.n}`, decode(v.s)])].map(([e, n, s]) => [e, n, fromSong(s, kind)]).filter((t) => t[2].length >= 4); box(`<h2>💡 Follow a ${kind === 'drums' ? 'beat' : 'song'}</h2><p>Play the one with the 👇. Go as slow as you like!</p>`, [...mine.map(([, v]) => [`🎼 ${esc(v.n)}`, () => learnTune(v)]), ...(ADDED.includes(kind) ? [['➕ Add a song', () => addSong()]] : []), ...lessons(kind).map((t) => [`${t[0]} ${t[1]}`, go(t)]), ...own.map((t) => [`${t[0]} ${t[1]}`, go(t)]), ['↩️ Back', null]]); } }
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
function run(notes, main = true, done = null) {
  stopPlay(); const t0 = performance.now(), p = { i: 0, held: new Map() }; playing = p;
  p.t = setInterval(() => { const now = performance.now() - t0; while (p.i < notes.length && notes[p.i][0] <= now) { const c = notes[p.i++][1]; if (isOff(c)) { p.held.get(c - OFF)?.(); p.held.delete(c - OFF); continue; } const off = sound(c, 0, .8); if (off) { p.held.get(c)?.(); p.held.set(c, off); } lit(c); } if (p.i >= notes.length) { stopPlay(); if (main) bar(); done?.(); } }, 8); bar();
}
function stopPlay() { const h = playing?.hear; clearInterval(playing?.t); playing?.held.forEach((off) => off()); playing = null; if (h) strip(); }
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
const signIn = async (why) => { const ok = await save.signIn(why); if (ok) await added.sync(); return ok; };   // one sign-in for both saves
$('keep').onclick = async () => { if (keep() && !save.user() && !practice) box('<h2>💾 Saved on this device</h2><p>Sign in to keep your songs on every device.</p>', [['🔑 Sign in', async () => { if (await signIn('Your songs will be there on any device.')) toast('☁️ Saved on your account!'); }, 'go'], ['Not now', null]]); };
async function share(s) {
  const url = new URL('./', location.href); url.search = ''; url.hash = 'song=' + s;
  try { if (navigator.share) await navigator.share({ title: 'Jam Room', text: 'Listen to my song!', url: url.href }); else { await navigator.clipboard.writeText(url.href); toast('🔗 Link copied!'); } } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t share just now.'); }
}
$('share').onclick = () => share(encode(song));

// ---- ➕ songs added from a file (midi.js) ----
const toBow = (keys) => keys.map((k) => { let m = k + BOWS[section][3]; if (m < BOWS[section][2][3]) m += 12; if (m > BOWS[section][2][0] + 6) m -= 12; return m + BOWS[section][1]; });
function learnTune(v) {
  const T = openTune(v.s); if (!T) return; stopPlay(); if (!ADDED.includes(kind)) kind = 'piano'; let keys = T.map((n) => n[1]);
  if (kind === 'bells') { keys = toBells(keys); if (!keys) { kind = 'piano'; keys = T.map((n) => n[1]); if ($('start').hidden) toast('🎹 This one needs the piano.'); } } if (kind === 'strings') keys = toBow(keys);
  chords = ''; tune = ['🎼', v.n, keys, { when: T.map((n) => n[0]), parts: partsOf(T) }]; at = 0; oct = 0; again = false; whole = false; if ($('start').hidden) { ready(); draw(); } else enter();
}
const partNow = () => { const P = tune[3].parts; let i = 0; while (i + 1 < P.length && P[i + 1] <= at) i++; return i; };
function strip() {   // which part (or the whole song), hear it, how fast, over and over
  const el = $('parts'), X = tune?.[3], h = !!playing?.hear; el.hidden = !X; $('app').classList.toggle('learning', !!X); $('app').classList.toggle('hearing', !!X && h); if (!X) return;
  const i = partNow(), n = tune[2].length, listen = `<button class="chip${h ? ' on' : ''}" data-p="hear">${h ? '⏹️ Stop' : whole ? '👂 Hear it all' : '👂 Hear it'}</button><button class="chip" data-p="slow" aria-label="Speed: ${{ .5: 'slow', .75: 'medium', 1: 'full speed' }[slow]}">${{ .5: '🐢 Slow', .75: '🚶 Medium', 1: '🐇 Full' }[slow]}</button>`;
  el.innerHTML = whole ? `<button class="chip" data-p="0" aria-label="Back to the start"${at ? '' : ' disabled'}>⏮️</button><b id="count">${at} of ${n}</b>${listen}`
    : `<button class="chip" data-p="-1" aria-label="Part before"${i || at ? '' : ' disabled'}>⏮️</button><b>Part ${i + 1}<i> of ${X.parts.length}</i></b><button class="chip" data-p="1" aria-label="Next part"${i + 1 < X.parts.length ? '' : ' disabled'}>⏭️</button>${listen}<button class="chip${again ? ' on' : ''}" data-p="again" aria-pressed="${again}" aria-label="Repeat this part">🔁</button>`;
}
const withOffs = (N) => N.flatMap(([t, c], i) => (isBow(c) ? [[t, c], [Math.min(t + 1500, N[i + 1]?.[0] ?? t + 900) - 1, c + OFF]] : [[t, c]]));   // bowed notes last until the next one
// plays the part, or the whole song, lighting up the keys. from: go on from this note (after a change of speed)
function hear(from) {
  const X = tune[3], i = partNow(), all = whole, a = from ?? (all ? 0 : X.parts[i]), b = all ? tune[2].length : X.parts[i + 1] ?? tune[2].length, add = kind === 'piano' ? VOICES[voice][2] : 0, back = all ? at : X.parts[i]; wake(); letGo(); setBeat('Off');
  run(withOffs(tune[2].slice(a, b).map((c, j) => [(X.when[a + j] - X.when[a]) / slow, c + add])), true, () => { at = back; marks(); strip(); if (all) toast('👏 That’s the whole song! Now you try.', 2600); });
  const p = playing; p.hear = true; p.note = () => Math.min(b - 1, a + Math.max(0, (kind === 'strings' ? Math.ceil(p.i / 2) : p.i) - 1)); $('play').disabled = true; strip(); awake(p);
  if (all) { const show = () => { if (playing !== p) return; const c = $('count'); if (c) c.textContent = `${p.note() + 1} of ${b}`; setTimeout(show, 200); }; show(); }
}
async function awake(p) { try { const w = await navigator.wakeLock?.request('screen'); if (!w) return; const t = setInterval(() => { if (playing !== p) { clearInterval(t); w.release(); } }, 500); } catch (e) { /* the screen may dim, that's all */ } }   // a whole song is longer than most phones stay lit
$('parts').onclick = (e) => {
  const p = e.target.closest('[data-p]')?.dataset.p; if (!p || !tune?.[3]) return; const P = tune[3].parts, i = partNow(), was = playing?.hear;
  if (p === 'hear') { if (was) { stopPlay(); bar(); } else hear(); return; }
  if (p === 'slow') { const here = was ? playing.note() : 0; slow = slow === .5 ? .75 : slow === .75 ? 1 : .5; if (was) hear(here); else strip(); return; }
  if (p === 'again') { again = !again; toast(again ? '🔁 This part, over and over' : '🔁 Off', 1300); strip(); return; }
  if (was) { stopPlay(); bar(); } at = p === '0' ? 0 : p === '1' ? P[Math.min(P.length - 1, i + 1)] : at > P[i] ? P[i] : P[Math.max(0, i - 1)]; marks(); strip();
};
const WRONG = {
  picture: 'That’s a picture or a PDF of the music. Jam Room needs a <b>MIDI</b> file, which has the notes inside.', xml: 'That’s a MusicXML or zip file, and Jam Room can’t open those yet. Look for a <b>MIDI</b> download of the same song. Its name ends in <b>.mid</b>.',
  sound: 'That’s a sound recording. Jam Room needs a <b>MIDI</b> file, which has the notes inside.', empty: 'There are no notes to learn in that file. Try another version of the song.',
  big: 'That file is too big to be a MIDI file.', broken: 'That file looks damaged. Try downloading it again, or try another version.', other: 'That isn’t a MIDI file. Its name should end in <b>.mid</b>.', full: '',
};
const APPLE = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
function addSong() {
  if (listTunes(added.data).length >= MAX_TUNES) { box(`<h2>You have ${MAX_TUNES} songs</h2><p>Throw one away first, then add a new one.</p>`, [['👍 OK', null, 'go']]); return; }
  const user = !!added.user();
  box(`<h2>➕ Add a song</h2><div class="yes"><p>✅ <b>You need a MIDI file</b><br>Its name ends in <b>.mid</b>, like <b>my-song.mid</b></p><p>❌ <b>These won’t work</b><br>PDF, photo, MP3, video, MusicXML, zip or a link</p></div><ol class="how"><li>Search the web for the <b>song’s name + MIDI file</b>.</li><li>Tap <b>Download</b> on the site. If it asks what kind, choose <b>MIDI</b>.</li><li>Tap 📂 below and pick the file. ${APPLE ? 'It’s in <b>Downloads</b>. Files that won’t work are gray.' : 'It’s usually in <b>Downloads</b>.'}</li></ol><p class="sm">Sounds wrong? Try another version of the song.</p><p class="sm">🔒 Only you can see songs you add.${user ? '' : ' Sign in to keep them on every device.'}</p>`, [['📂 Pick the file', () => pick(), 'go'], ...(user ? [] : [['🔑 Sign in first', async () => { await signIn('Songs you add will be there on any device.'); addSong(); }]]), ['↩️ Back', null]]);
}
const pick = () => { const f = $('file'); f.value = ''; if (APPLE) f.accept = '.mid,.midi,audio/midi,audio/x-midi'; else f.removeAttribute('accept'); f.click(); };   // some Android phones gray out .mid files, so they show every file
$('file').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return; let m;
  try { if (f.size > MAX_FILE) { const h = new Uint8Array(await f.slice(0, 64).arrayBuffer()), k = sniff(h); throw new Error(k === 'midi' || k === 'other' ? 'big' : k); } m = readMidi(new Uint8Array(await f.arrayBuffer())); m.parts = m.parts.filter((p) => lineOf(p).length >= 4).slice(0, 12); if (!m.parts.length) throw new Error('empty'); }
  catch (x) { box(`<h2>🤔 That didn’t work</h2><p>${WRONG[x.message] || WRONG.broken}</p>`, [['📂 Pick another file', () => pick(), 'go'], ['↩️ Back', null]]); return; }
  choose(m.parts, nameOf(f.name));
};
// which part is the tune, and which keys: hear them, then save
function choose(parts, name) {
  let on = 0, easy = false, all = false, ear = -1; const d = $('dlg'), made = () => fitKeys(lineOf(parts[on]), easy), label = (p, i) => p.name || (p.sound ? p.sound : `Part ${i + 1}`);
  const quiet = () => { if (ear >= 0) { ear = -1; stopPlay(); } };
  const body = () => {
    const T = made(), hard = blacks(fitKeys(lineOf(parts[on]))), few = innerHeight < 760 ? 2 : 3, show = all ? parts : parts.slice(0, few), long = lineOf(parts[on]).length > MAX_LINE;
    return `<div id="pickpart"><h3>Which part is the tune?</h3>${show.map((p, i) => `<div class="part${i === on ? ' on' : ''}"><button data-part="${i}" aria-pressed="${i === on}"><b>${i === on ? '✅ ' : ''}${esc(label(p, i))}</b><i>${i ? `${lineOf(p).length} notes` : '⭐ Our best guess'}</i></button><button class="ic" data-ear="${i}" aria-label="Hear ${esc(label(p, i))}">${ear === i ? '⏹️' : '👂'}</button></div>`).join('')}${parts.length > few && !all ? `<button class="chip" data-all>Show ${parts.length - few} more</button>` : ''}
      ${hard ? `<h3>Which keys?</h3><div class="two"><button data-easy="0" aria-pressed="${!easy}"><b>🎼 As written</b><i>Matches the sheet music</i></button><button data-easy="1" aria-pressed="${easy}"><b>🙂 Easier</b><i>${blacks(fitKeys(lineOf(parts[on]), true)) ? 'Fewer black keys' : 'No black keys'}</i></button></div>` : ''}<p class="sm">${T.length} notes in ${partsOf(T).length} short parts${long ? `. It’s a long one, so this is the first ${MAX_LINE} notes` : ''}</p></div>`;
  };
  box(`<h2>🎼 Your song</h2><label class="nmf">Name<input id="tname" maxlength="${NAME_LEN}" autocomplete="off" value="${esc(name)}"></label>${body()}`, [['💾 Save and learn it', () => { quiet(); store(made(), cleanName(nm()) || name); }, 'go'], ['↩️ Back', quiet]]);
  let typed = name; const nm = () => typed; $('tname').oninput = (e) => { typed = e.target.value; }; d.addEventListener('close', quiet, { once: true });
  const was = d.onclick, redraw = () => { $('pickpart').outerHTML = body(); };
  d.onclick = (e) => {
    const b = e.target.closest('button')?.dataset; if (!b || b.k != null) return was(e);
    if (b.all != null) all = true; if (b.part != null) { if (+b.part !== on) quiet(); on = +b.part; }
    if (b.easy != null) { easy = b.easy === '1'; const play = ear >= 0; quiet(); if (play) b.ear = String(on); }
    if (b.ear != null) { const i = +b.ear, stop = ear === i; quiet(); if (!stop) { on = i; ear = i; wake(); warm('piano'); run(made().slice(0, 40), false, () => { ear = -1; if ($('pickpart')) redraw(); }); } }
    redraw();
  };
}
function store(T, n) {
  const s = packTune(T), same = listTunes(added.data).find(([, v]) => v.s === s), v = { n, s, t: Date.now() };
  if (same) { added.data.tunes[same[0]] = v; } else added.data.tunes['t' + Date.now().toString(36)] = v; added.put(); kind = 'piano'; learnTune(v);
  toast(added.user() ? '💾 Saved!' : '💾 Saved on this device', 2200);
}

// ---- start screen ----
function enter() { wake(); for (const k of ['drums', 'bells', 'guitar', 'piano'].filter((k) => k !== kind)) warm(k); ready(); $('start').hidden = true; window.jgUsage?.start(); draw(); }
function menu() {
  const L = list(save.data), A = listTunes(added.data);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div style="font-size:54px">🎹🎻🎸🥁</div><h2>Jam Room</h2><p>Tap to play anything you like, then record your own song!</p>
    <button class="wide go" data-do="go">▶️ ${song.length ? 'Keep playing' : 'Play'}</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your songs are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your songs</button>'}<a class="wide" href="../">🏠 All games</a></div>
    <div class="card"><h3>🎼 Songs I added</h3>${A.length ? A.map(([k, v]) => `<div class="song"><b>${esc(v.n)}</b><button class="ic" data-learn="${k}" aria-label="Learn ${esc(v.n)}">▶️</button><button class="ic" data-drop="${k}" aria-label="Throw away ${esc(v.n)}">🗑️</button></div>`).join('') : '<p>Have a song you want to learn? Add its MIDI file (the name ends in .mid) and the keys will show you how to play it.</p>'}<button class="wide" data-do="add">➕ Add a song</button></div>
    ${L.length ? `<div class="card"><h3>🎵 My songs</h3>${L.map(([k, v]) => `<div class="song"><b>${icons(decode(v.s))} Song ${v.n}</b><button class="ic" data-open="${k}" aria-label="Open song ${v.n}">▶️</button><button class="ic" data-share="${k}" aria-label="Share song ${v.n}">📤</button><button class="ic" data-del="${k}" aria-label="Throw away song ${v.n}">🗑️</button></div>`).join('')}</div>` : ''}`;
}
const icons = (s) => KINDS.filter(([k]) => s.some(([, c]) => kindOf(c) === k)).map(([, e]) => e).join('');
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, v = save.data.songs[d.open || d.share || d.del];
  if (d.do === 'go') enter();
  if (d.do === 'add') addSong();
  if (d.learn) { const t = added.data.tunes[d.learn]; if (t) learnTune(t); }
  if (d.drop) { const t = added.data.tunes[d.drop]; box(`<h2>Throw away ${esc(t.n)}?</h2>`, [['Keep it', null, 'go'], ['🗑️ Throw away', () => { added.data.tunes[d.drop] = { x: Date.now() }; added.put(); menu(); }]]); }
  if (d.do === 'learn') { if (kept) learn(); else sure(learn); }
  if (d.do === 'sign' && await signIn('Your songs will be there on any device.')) { menu(); }
  if (d.do === 'how') box('<h2>❓ How to play</h2><p>🎹 Pick an instrument and tap. Slide to play lots of notes!</p><p>⏺️ Record, then ⏹️ Stop. ▶️ plays it back.</p><p>➕ Record again to add another instrument on top.</p><p>💡 Follow a song shows what to play next, on any instrument. Record your own song and others can learn it too!</p><p>➕ Add a song puts in the notes from a MIDI file (a grown-up can help find one), so you can learn almost any song, in short parts or the whole song at once. 👂 plays it for you first.</p><p>🎶 Chords: one key plays three notes that fit. 🎚️ The sound button changes the piano into an organ, a music box and more. ⚡ makes the guitar electric.</p><p>🎻 On the strings, hold your finger down to keep the bow going, and slide to the next note.</p><p>➕ Mix a sound in: every note plays two sounds as one, like piano and violin.</p><p>🪩 turns on a beat. 🐢 and 🐇 change its speed. 📤 sends your song to a friend.</p><p>No sound? Turn the volume up.</p>', [['👍 Got it', null, 'go']]);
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
