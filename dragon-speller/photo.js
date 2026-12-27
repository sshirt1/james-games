// 📷 Reads a spelling list from a photo, right on the device: the picture is never sent or saved anywhere.
// Uses Tesseract (vendor/, Apache 2.0 license), about 7 MB, loaded only the first time someone picks a photo.
let worker = null, onStep = () => {};
const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
async function ready() {
  if (worker) return worker;
  const at = (f) => new URL(`./vendor/${f}`, import.meta.url).href; if (!window.Tesseract) await script(at('tesseract.min.js'));
  const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  worker = await window.Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at(simd ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, gzip: true, logger: (m) => onStep(m.status === 'recognizing text' ? .3 + m.progress * .7 : .15) });
  return worker;
}
// the photo at a good size for reading, in gray with the shadows evened out
async function prepare(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1800 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); img.close?.();
  const d = x.getImageData(0, 0, w, h), p = d.data, n = w * h, g = new Float32Array(n), S = new Float64Array((w + 1) * (h + 1)), R = Math.round(Math.max(w, h) / 24);
  for (let i = 0; i < n; i++) g[i] = p[i * 4] * .3 + p[i * 4 + 1] * .59 + p[i * 4 + 2] * .11;
  for (let j = 0; j < h; j++) { let s = 0; for (let i = 0; i < w; i++) { s += g[j * w + i]; S[(j + 1) * (w + 1) + i + 1] = S[j * (w + 1) + i + 1] + s; } }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = Math.max(0, i - R), b = Math.min(w, i + R), e = Math.max(0, j - R), f = Math.min(h, j + R), m = (S[f * (w + 1) + b] - S[e * (w + 1) + b] - S[f * (w + 1) + a] + S[e * (w + 1) + a]) / ((b - a) * (f - e)), v = Math.max(0, Math.min(255, 255 - (m - g[j * w + i] - 6) * 4)), q = (j * w + i) * 4; p[q] = p[q + 1] = p[q + 2] = v; }
  x.putImageData(d, 0, 0); return c;
}
export async function readPhoto(file, step) { onStep = step || (() => {}); onStep(.05); const pic = await prepare(file), w = await ready(), { data } = await w.recognize(pic); return data.text; }
