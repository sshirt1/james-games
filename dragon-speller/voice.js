// 🔊 Says the words. voice/<word>.bin holds our own recordings of a word (made and checked with a speech recognizer, see tools/make-voice.py):
// at a normal speed, slowly, and in its sentence. A word with no recording (or offline) is said by the best voice the device has.
// The file: three lengths (16 bits each, little-endian), then the three mp3s one after another; the sentence can be empty.
import { loud } from '../pinochle/js/loud.js';
import { canSay } from '../pinochle/js/kidkit.js';
const got = new Map(); let ac = null, on = [], turn = 0;
const audio = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); } catch (e) { /* no sound here */ } return ac; };
// an iPhone only lets sound start from a tap; after that, words can say themselves
for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, () => { loud(); audio(); }, { capture: true, passive: true });
export function clips(w) {
  if (!got.has(w)) got.set(w, fetch(`./voice/${encodeURIComponent(w)}.bin`).then(async (r) => {
    if (!r.ok) { if (r.status !== 404) got.delete(w); return null; }
    const b = await r.arrayBuffer(), v = new DataView(b); let at = 6; return [0, 1, 2].map((i) => { const n = v.getUint16(i * 2, true); at += n; return n ? b.slice(at - n, at) : null; });
  }).catch(() => { got.delete(w); return null; }));
  return got.get(w);
}
export const ready = (words) => words.slice(0, 45).forEach(clips);   // fetched before they're needed
export function hush() { turn++; on.forEach((s) => { try { s.stop(); } catch (e) { /* already done */ } }); on = []; try { speechSynthesis.cancel(); } catch (e) { /* no voice here */ } }
const PLAN = { ask: [[0, 0], [2, .45], [0, .6]], word: [[0, 0]], slow: [[1, 0], [1, .7]], sentence: [[2, 0], [0, .6]] };
// how: 'ask' (like a teacher: word, sentence, word), 'word', 'slow' (twice) or 'sentence'. Gives false when nothing here can speak.
export async function speak(w, how, sentence) {
  hush(); const me = turn, c = await Promise.race([clips(w), new Promise((ok) => setTimeout(ok, 2500, null))]); if (me !== turn) return true;
  const a = c && audio();
  if (a) try {
    const plan = PLAN[how].filter(([i]) => c[i]), buf = await Promise.all(plan.map(([i]) => a.decodeAudioData(c[i].slice(0)))); if (me !== turn) return true;
    let t = a.currentTime + .05; buf.forEach((b, i) => { const s = a.createBufferSource(); t += plan[i][1]; s.buffer = b; s.connect(a.destination); s.start(t); t += b.duration; on.push(s); }); return true;
  } catch (e) { if (me !== turn) return true; }
  return canSay() && device(w, how, sentence, me);
}
// the joke voices come first in an iPhone's list, so choose by name: a downloaded good one, then the usual clear ones
const JOKE = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
export function bestVoice(all, slow) {
  const score = (v) => (/^en[-_]US/i.test(v.lang) ? 8 : 0) + (JOKE.test(v.name) ? -20 : 0) + (/premium|enhanced|natural|neural/i.test(v.name) ? 4 : 0) + (/samantha|ava|allison|zoe|joelle|evan|google us|aria|jenny/i.test(v.name) ? 3 : 0) + (slow && v.localService ? 5 : 0);
  return all.filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null;
}
function device(w, how, sentence, me) {   // slow: a voice kept on the device, since online ones often ignore the speed
  try {
    const slow = how === 'slow', voice = bestVoice(speechSynthesis.getVoices(), slow), say = how === 'word' ? [w] : slow ? [w, w] : how === 'sentence' ? [sentence || w, w] : sentence ? [w, sentence, w] : [w, w];
    const next = () => { if (me !== turn || !say.length) return; const u = new SpeechSynthesisUtterance(say.shift()); u.lang = 'en-US'; u.rate = slow ? .35 : .8; if (voice) u.voice = voice; u.onend = () => setTimeout(next, 600); speechSynthesis.speak(u); device.u = u; };
    setTimeout(next, 60); return true;
  } catch (e) { return false; }
}
if (canSay()) speechSynthesis.getVoices();
