// 🔊 Jam Room's instruments. Every sound is made here from math, so there's nothing to download and it's all ours.
import { BELLS, CHORDS } from './engine.js';
const SR = 22050, cache = new Map(), hz = (m) => 440 * 2 ** ((m - 69) / 12);
let ac = null, out = null;
export function wake() {
  if (!ac) {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iPads */ }   // play even with the silent switch on
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 6; out = ac.createGain(); out.gain.value = .8; out.connect(c).connect(ac.destination);
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
function make(sec, f) { const n = Math.floor(SR * sec), b = ac.createBuffer(1, n, SR), d = b.getChannelData(0); f(d, n); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) d[i] = (d[i] / (m || 1)) * Math.min(1, (n - i) / 400); return b; }
const S2 = Math.PI * 2;
const tone = (f, sec, parts) => make(sec, (d) => { for (const [h, a, k] of parts) { if (f * h > SR / 2.2) continue; for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] += a * Math.exp(-t * k) * Math.sin(S2 * f * h * t) * Math.min(1, t * 250); } } });
const piano = (m) => tone(hz(m), 1.9, [[1, 1, 2.2], [2, .5, 3], [3, .28, 4], [4, .14, 5.5], [5, .07, 7], [1.003, .35, 2.6]]);
const bell = (m) => tone(hz(m), 1.6, [[1, 1, 3], [3.93, .4, 8], [9.2, .15, 16]]);
function string(m) {   // a plucked string: a burst of noise going round and round, getting softer
  const N = Math.round(SR / hz(m)), b = make(2.2, (d) => { let r = 0; for (let i = 0; i < N; i++) { r = r * .5 + (Math.random() * 2 - 1) * .5; d[i] = r; } for (let i = N; i < d.length; i++) d[i] = .497 * (d[i - N] + (d[i - N - 1] || 0)); });
  b.rate = hz(m) * (N + .5) / SR; return b;
}
const noise = () => Math.random() * 2 - 1;
const drum = [
  () => make(.45, (d) => { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; p += S2 * (48 + 110 * Math.exp(-t * 28)) / SR; d[i] = Math.sin(p) * Math.exp(-t * 8); } }),
  () => make(.25, (d) => { for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = noise() * .7 * Math.exp(-t * 19) + .6 * Math.sin(S2 * 190 * t) * Math.exp(-t * 26); } }),
  () => make(.09, (d) => { let q = 0; for (let i = 0; i < d.length; i++) { const x = noise(); d[i] = (x - q) * Math.exp(-i / SR * 60); q = x; } }),
  () => make(.4, (d) => { let q = 0; for (let i = 0; i < d.length; i++) { const x = noise(); d[i] = (x - q) * Math.exp(-i / SR * 10); q = x; } }),
  () => make(.45, (d) => { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; p += S2 * (170 + 70 * Math.exp(-t * 20)) / SR; d[i] = Math.sin(p) * Math.exp(-t * 8); } }),
  () => make(.6, (d) => { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; p += S2 * (95 + 50 * Math.exp(-t * 18)) / SR; d[i] = Math.sin(p) * Math.exp(-t * 6); } }),
  () => make(1.5, (d) => { let q = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, x = noise(); d[i] = ((x - q) * .7 + .25 * Math.sin(S2 * 3170 * t) * Math.sin(S2 * 411 * t)) * Math.exp(-t * 3); q = x; } }),
  () => make(.22, (d) => { for (let i = 0; i < d.length; i++) { const t = i / SR, k = t < .012 ? t : t < .024 ? t - .012 : t - .024; d[i] = noise() * Math.exp(-k * (t < .024 ? 180 : 26)); } }),
];
const buf = (key, f) => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); };
function start(b, gain, when) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = b.rate || 1; g.gain.value = gain; s.connect(g).connect(out); s.start(when); }
export function play(c) {
  wake(); const now = ac.currentTime;
  if (c < 25) start(buf(c, () => piano(60 + c)), .5, now);
  else if (c < 40) start(buf(c, () => bell(BELLS[c - 25])), .4, now);
  else if (c < 50) CHORDS[c - 40][1].forEach((m, i) => start(buf('g' + m, () => string(m)), .33, now + i * .022));
  else if (c < 90) { const m = CHORDS[Math.floor((c - 50) / 6)][1][(c - 50) % 6]; start(buf('g' + m, () => string(m)), .55, now); }
  else start(buf(c, drum[c - 90]), [.95, .55, .3, .32, .7, .8, .42, .55][c - 90], now);
}
// get an instrument's sounds ready a few at a time, so the first tap is quick
export function warm(kind) {
  const jobs = kind === 'piano' ? Array.from({ length: 25 }, (_, i) => () => buf(i, () => piano(60 + i))) : kind === 'bells' ? BELLS.map((m, i) => () => buf(25 + i, () => bell(m)))
    : kind === 'guitar' ? [...new Set(CHORDS.flatMap(([, s]) => s))].map((m) => () => buf('g' + m, () => string(m))) : drum.map((f, i) => () => buf(90 + i, f));
  const go = () => { if (jobs.length) { jobs.shift()(); setTimeout(go, 12); } }; wake(); go();
}
