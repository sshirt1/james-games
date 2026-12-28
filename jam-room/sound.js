// 🔊 Jam Room's instruments. Every sound is made here from math, so there's nothing to download and it's all ours.
import { BELLS, CHORDS, isBow, bowMidi, ELEC } from './engine.js';
import { loud } from '../pinochle/js/loud.js';
const SR = 22050, S2 = Math.PI * 2, cache = new Map(), hz = (m) => 440 * 2 ** ((m - 69) / 12);
let ac = null, out = null;
export function wake() {
  loud();   // play even with the silent switch on
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    // loud chords are rounded off here. (A compressor would do it too, but it holds every sound back a little.)
    const c = ac.createWaveShaper(), v = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 3; v[i] = Math.abs(x) < .5 ? x : Math.sign(x) * (.5 + .45 * Math.tanh((Math.abs(x) - .5) / .45)); } c.curve = v;
    out = ac.createGain(); out.gain.value = .8 / 3; out.connect(c).connect(ac.destination);
    // a sound too quiet to hear keeps the speaker awake, so the next note doesn't have to wait for it
    const h = ac.createBuffer(1, SR, SR), d = h.getChannelData(0); for (let i = 0; i < SR; i++) d[i] = (Math.random() - .5) * 2e-5; const s = ac.createBufferSource(); s.buffer = h; s.loop = true; s.connect(ac.destination); s.start();
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
export const rest = () => { if (ac?.state === 'running') ac.suspend().catch(() => {}); };
function make(sec, f) { const n = Math.floor(SR * sec), b = ac.createBuffer(1, n, SR), d = b.getChannelData(0); f(d, n); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) d[i] = (d[i] / (m || 1)) * Math.min(1, (n - i) / 400); return b; }
// each part is a wave that gets quieter: [how many times higher, how loud, how fast it fades]. Turned step by step, which is much quicker than Math.sin.
const tone = (f, sec, parts, attack = .004) => make(sec, (d) => {
  for (const [h, a, k] of parts) { if (f * h > SR / 2.2) continue; const w = S2 * f * h / SR, g = Math.exp(-k / SR), cr = Math.cos(w) * g, ci = Math.sin(w) * g; let x = a, y = 0; for (let i = 0; i < d.length; i++) { d[i] += y; const n = x * cr - y * ci; y = x * ci + y * cr; x = n; } }
  const m = attack * SR; for (let i = 0; i < m; i++) d[i] *= i / m;
});
const piano = (m) => tone(hz(m), 1.9, [[1, 1, 2.2], [2, .5, 3], [3, .28, 4], [4, .14, 5.5], [5, .07, 7], [1.003, .35, 2.6]]);
const bell = (m) => tone(hz(m), 1.6, [[1, 1, 3], [3.93, .4, 8], [9.2, .15, 16]]);
// the other sounds for the piano keys, in the order of VOICES (engine.js)
const VOICE = [
  (m) => tone(hz(m + 12), 1.8, [[1, 1, 2.6], [2.76, .3, 7], [5.4, .16, 13]], .002),
  (m) => tone(hz(m), 1.7, [1, 2, 3, 4, 5, 6, 7].flatMap((h) => [[h * .9965, .5 / h, .9], [h * 1.0035, .5 / h, .9]]), .07),
  (m) => tone(hz(m), 1.1, [[.5, .5, .3], [1, 1, .3], [2, .6, .3], [3, .3, .3], [4, .35, .3], [8, .12, .3]], .012),
  (m) => tone(hz(m), 1.3, [1, 3, 5, 7, 9].flatMap((h) => [[h, .8 / h, 1.6 + h * .5], [h * 1.008, .6 / h, 1.6 + h * .5]]), .006),
], LOUD = [.4, .3, .27, .3, .5, .36];
function string(m) {   // a plucked string: a burst of noise going round and round, getting softer
  const N = Math.round(SR / hz(m)), b = make(2.2, (d) => { let r = 0; for (let i = 0; i < N; i++) { r = r * .5 + (Math.random() * 2 - 1) * .5; d[i] = r; } for (let i = N; i < d.length; i++) d[i] = .497 * (d[i - N] + (d[i - N - 1] || 0)); });
  b.rate = hz(m) * (N + .5) / SR; return b;
}
// ⚡ electric: the same kind of string, ringing longer, through an amp turned up until it growls, then a speaker that softens the fizz
function electric(m) {
  const f = hz(m), N = Math.floor(SR / f), w = Math.max(.08, Math.min(.5, 65 / f)), g = Math.exp(-.9 / f), b = make(3, (d) => {
    let r = 0, top = 0; for (let i = 0; i < N; i++) { r = r * .35 + (Math.random() * 2 - 1) * .65; d[i] = r; } for (let i = N; i < d.length; i++) d[i] = g * ((1 - w) * d[i - N] + w * (d[i - N - 1] || 0));   /* high strings lose less of their ring each time round */
    for (let i = N; i < N * 6; i++) top = Math.max(top, Math.abs(d[i])); let a = 0, c = 0, q = 0, o = 0;
    for (let i = 0; i < d.length; i++) { const x = d[i] / top, y = Math.tanh(9 * x + .35 * x * x), h = y - q + .985 * o; q = y; o = h; a += .62 * (h - a); c += .62 * (a - c); d[i] = c * Math.exp(-i / SR * .5); }
  });
  b.rate = f * (N + w) / SR; return b;
}
// 🎻 a bow on a string: one wave with a violin's ring to it (its wooden body makes some high parts louder), read a little faster and slower
// five times a second for the vibrato. The last second goes round and round for as long as the finger stays down.
const BODY = [[[280, 1, 120], [470, 1.1, 140], [1100, .5, 350], [2800, .85, 800]], [[220, 1, 100], [380, 1.1, 130], [900, .5, 300], [2000, .6, 700]], [[110, .9, 60], [220, 1.1, 100], [600, .6, 250], [1300, .5, 500]]];
function bow(c) {
  const v = c < 312 ? 0 : c < 360 ? 1 : 2, f = hz(bowMidi(c)), F = Math.round(f), W = 2048, w = new Float32Array(W + 1), n = Math.floor(SR * 1.72), b = ac.createBuffer(1, n, SR), d = b.getChannelData(0);
  for (let h = 1; h * f < SR / 2.3 && h <= 40; h++) { let a = .22; for (const [at, up, wide] of BODY[v]) a += up * Math.exp(-(((h * f - at) / wide) ** 2)); a *= (h % 2 ? 1 : .85) / h ** 1.05; for (let i = 0; i <= W; i++) w[i] += a * Math.sin(S2 * (h * i / W + h * h * .13)); }
  let m = 0; for (const x of w) m = Math.max(m, Math.abs(x)); const deep = [.0075, .007, .006][v], slow = [.05, .06, .08][v]; let p = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, on = Math.min(1, Math.max(0, (t - .15) / .5)), wob = Math.sin(S2 * 5 * t); p += F / SR * (1 + deep * on * wob); p -= Math.floor(p); const q = p * W, k = Math.floor(q), up = Math.min(1, t / slow), hiss = t < .12 ? (Math.random() - .5) * .5 * (1 - t / .12) : 0; d[i] = up * ((w[k] + (w[k + 1] - w[k]) * (q - k)) / m * (1 + .06 * on * wob) + hiss * up); }
  b.rate = f / F; b.loop = [.7, 1.7]; return b;
}
const HELD = 8;   // seconds a bow lasts if nobody lets go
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
function start(b, gain, when) { const s = ac.createBufferSource(), g = ac.createGain(); if (b.loop) { s.loop = true; [s.loopStart, s.loopEnd] = b.loop; } s.buffer = b; s.playbackRate.value = b.rate || 1; g.gain.value = gain; s.connect(g).connect(out); s.start(when); if (!b.loop) return null;
  const t0 = Math.max(when, ac.currentTime), end = (t) => { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, t, .07); s.stop(t + .6); }; g.gain.setTargetAtTime(0, t0 + HELD, .07); s.stop(t0 + HELD + .6);
  return () => end(Math.max(ac.currentTime, t0 + .16)); }   // let go
const eBuf = (m) => buf('e' + m, () => electric(m)), sBuf = (m) => buf('g' + m, () => string(m)), vBuf = (c) => { const v = Math.floor((c - 100) / 30), n = (c - 100) % 30; return buf(c, () => (v < 4 ? VOICE[v](60 + n) : v === 4 ? string(60 + n) : bell(72 + n))); }, wBuf = (c) => buf(c, () => bow(c));
// A bowed sound gives back a function that lets go of it.
// wait: play it this many ms from now, exactly on time (for the beat). soft: part of a chord
export function play(c, wait = 0, soft = 1) {
  wake(); const now = wait > 0 ? ac.currentTime + wait / 1000 : 0;
  if (isBow(c)) return start(wBuf(c), (c < 312 ? .3 : c < 360 ? .32 : .4) * soft, now);
  if (c >= 450) { start(eBuf(60 + c - 450), .26 * soft, now); return null; }
  const el = c >= 400, gBuf = el ? eBuf : sBuf; if (el) c -= ELEC;
  if (c < 25) start(buf(c, () => piano(60 + c)), .5 * soft, now);
  else if (c < 40) start(buf(c, () => bell(BELLS[c - 25])), .4 * soft, now);
  else if (c < 50) CHORDS[c - 40][1].forEach((m, i) => start(gBuf(m), (el ? .13 : .33) * soft, (now || ac.currentTime) + i * .022));
  else if (c < 90) start(gBuf(CHORDS[Math.floor((c - 50) / 6)][1][(c - 50) % 6]), (el ? .3 : .55) * soft, now);
  else if (c < 100) start(buf(c, drum[c - 90]), [.95, .55, .3, .32, .7, .8, .42, .55][c - 90], now);
  else start(vBuf(c), LOUD[Math.floor((c - 100) / 30)] * soft, now);
  return null;
}
// get sounds ready before they're needed, one at a time between frames, so no tap has to wait for its sound to be made
let jobs = [], busy = false;
export function warm(kind, add = 0) {
  const J = kind === 'strings' ? add.map((c) => () => wBuf(c)) : kind === 'piano' && add >= 280 ? Array.from({ length: 25 }, (_, i) => () => wBuf(add + i)) : kind === 'piano' && add === 450 ? Array.from({ length: 25 }, (_, i) => () => eBuf(60 + i)) : kind === 'piano' ? Array.from({ length: 25 }, (_, i) => () => (add ? vBuf(add + i) : buf(i, () => piano(60 + i)))) : kind === 'bells' ? BELLS.map((m, i) => () => buf(25 + i, () => bell(m)))
    : kind === 'guitar' ? [...new Set(CHORDS.flatMap(([, s]) => s))].map((m) => () => (add ? eBuf : sBuf)(m)) : drum.map((f, i) => () => buf(90 + i, f));
  wake(); jobs = [...J, ...jobs]; if (busy) return; busy = true; const go = () => { if (jobs.length) { jobs.shift()(); setTimeout(go, 4); } else busy = false; }; go();
}
