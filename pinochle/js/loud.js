// 🔊 Play a game's sounds even when an iPhone or iPad is on silent. Call loud() from a tap, before or after making the AudioContext.
// Only for games without a microphone (it would turn the mic off), where the sound is the point: it also pauses music from other apps.
// An iPhone can't do both, so loud(true) is the other way: music from other apps keeps playing, and the silent switch works again.
let el = null;
export const iPhone = () => !!navigator.audioSession || /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export function loud(mix = false) {
  const type = mix ? 'ambient' : 'playback';
  try { if (navigator.audioSession) { if (navigator.audioSession.type !== type) navigator.audioSession.type = type; return; } } catch (e) { /* an older one: do it the other way */ }
  if (mix) { el?.pause(); return; } if (!iPhone()) return;
  // before iOS 16.4: while an <audio> element is playing (here: silence, over and over), other sounds ignore the silent switch too
  if (!el) {
    const n = 4000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
    s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
    el = document.createElement('audio'); el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny'); el.disableRemotePlayback = true; el.loop = true; el.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    document.addEventListener('visibilitychange', () => { if (document.hidden) el.pause(); });
  }
  if (el.paused) el.play().catch(() => {});
}
