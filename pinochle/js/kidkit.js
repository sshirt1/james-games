// Little helpers shared by the kids' learning games (comet-keys, dragon-speller, tick-tock-shop). The look is in kidkit.css.
export const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
export function shuffle(a, r = Math.random) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function toast(t, ms = 1700) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); }
// a pop-up: btns = [[text, what to do, class], …]. Escape does what the last button does.
export function box(html, btns) {
  const d = $('dlg'); d.innerHTML = html + btns.map(([t, , c], k) => `<button class="wide ${c || ''}" data-k="${k}">${t}</button>`).join('');
  d.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k != null) { d.close(); btns[k][1]?.(); } };
  d.oncancel = (e) => { e.preventDefault(); d.close(); btns[btns.length - 1][1]?.(); }; if (!d.open) d.showModal(); d.scrollTop = 0; return d;
}
let ac = null;
export function note(f, d = .14, wait = 0, type = 'triangle', v = .14) {
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + wait;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } catch (e) { /* no sound here */ }
}
export const good = () => { note(660, .12); note(880, .2, .09); };
export const oops = () => note(190, .2, 0, 'sine', .2);
export const tada = () => [523, 659, 784, 1047].forEach((f, k) => note(f, .3, k * .11));
export function confetti(n = 50) { const C = ['#ff6b6b', '#ffd43b', '#51cf66', '#339af0', '#cc5de8', '#ff922b']; for (let k = 0; k < n; k++) { const b = document.createElement('div'); b.className = 'bit'; b.style.cssText = `left:${Math.random() * 100}vw;background:${C[k % 6]};animation-delay:${Math.random() * .6}s`; document.body.append(b); setTimeout(() => b.remove(), 3500); } }
export const canSay = () => 'speechSynthesis' in window;
export function say(text, rate = .85) {
  if (!canSay()) return false;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = rate; const v = speechSynthesis.getVoices().filter((x) => /^en[-_]US/i.test(x.lang)); u.voice = v.find((x) => /samantha|ava|allison|google us/i.test(x.name)) || v[0] || null; speechSynthesis.speak(u); return true; } catch (e) { return false; }
}
