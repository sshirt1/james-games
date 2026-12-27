// 🐉 Dragon Speller: words, questions and saves, with no page code (test/engine.test.mjs).
// Each word has a strength 0–5: right answers raise it and make the next question harder, misses lower it.
// Progress: { words: { <word>: [strength, when] }, lists: { <id>: { n: name, w: [words], t } or { x: when thrown away } }, warm: total warmth, g: grade, t }.
export const GRADES = [
  ['K', 'cat dog sun hat bed pig run big red cup box fox hop map net pen sit ten top van bug jam lip mud nap pot rug web yes zip'],
  ['1st', 'ship fish shop then this that with when chin much duck back bell hill jump hand nest frog flag stop swim snack plant cake bike home game name five nose'],
  ['2nd', 'rain play green sleep boat road night light house mouse bird girl farm star storm happy funny puppy apple little water after under seven never sister winter summer party table'],
  ['3rd', 'because friend people school family animal center circle special picture monster rabbit kitchen problem weather garden finger morning yellow laughing enough thought brought believe favorite tomorrow surprise important different beautiful'],
  ['4th', 'island answer listen castle knife wrist autumn library calendar separate probably remember terrible possible invisible adventure furniture creature vacation direction attention musician electric distance language neighbor exercise business minute fortunate'],
  ['5th', 'rhythm necessary government environment restaurant temperature vegetable definitely immediately embarrass occasion parallel privilege recommend schedule mischievous conscience accommodate achievement exaggerate nuisance guarantee lightning immigrant competition civilization communicate independent ingredient knowledge'],
].map(([g, s]) => [g, s.split(' ')]);
export const PER_EGG = 12, DRAGONS = 24, MAX_WORDS = 40, MAX_LISTS = 40;
const DAY = 864e5, REST = [0, 0, 1, 3, 7, 14];   // days before a word is due again
export const strength = (d, w) => d.words[w]?.[0] || 0;
export const lists = (d) => Object.entries(d.lists).filter(([, l]) => l.w).sort((a, b) => b[1].t - a[1].t);
export const learned = (d) => Object.keys(d.words);
export const due = (d, now) => learned(d).filter((w) => { const [s, t] = d.words[w]; return now - t >= REST[s] * DAY; }).sort((a, b) => d.words[a][0] - d.words[b][0] || d.words[a][1] - d.words[b][1]);
const mix = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// an adventure: up to 8 words, weakest first, with a couple of strong ones for confidence
export function choose(d, words, n = 8, r = Math.random) { const by = mix(words, r).sort((a, b) => strength(d, a) - strength(d, b)); if (by.length <= n) return mix(by, r); return mix([...by.slice(0, n - 2), ...mix(by.slice(n - 2), r).slice(0, 2)], r); }
export const kindFor = (s, w, r = Math.random) => (s <= 0 ? 'peek' : s === 1 ? 'tiles' : s === 2 ? 'extra' : s === 3 ? (w.length > 3 && r() < .5 ? 'spot' : 'gaps') : 'type');
// spellings a child might really write, never the word itself or another word we know
const KNOWN = new Set(GRADES.flatMap(([, w]) => w));
export function wrongs(w, n = 3, r = Math.random) {
  const out = new Set(), swap = [['ie', 'ei'], ['ei', 'ie'], ['ea', 'ee'], ['ee', 'ea'], ['ai', 'ay'], ['ay', 'ai'], ['ou', 'ow'], ['ow', 'ou'], ['er', 'ur'], ['ir', 'er'], ['ck', 'k'], ['ph', 'f'], ['gh', ''], ['tion', 'shun'], ['le', 'el'], ['kn', 'n'], ['wr', 'r'], ['c', 'k'], ['k', 'c'], ['s', 'z'], ['f', 'ph']];
  for (const [a, b] of swap) { const i = w.indexOf(a); if (i >= 0) out.add(w.slice(0, i) + b + w.slice(i + a.length)); }
  for (let i = 0; i < w.length; i++) { if (w[i] === w[i + 1]) out.add(w.slice(0, i) + w.slice(i + 1)); else if (i && i < w.length - 1 && /[lmnprst]/.test(w[i])) out.add(w.slice(0, i) + w[i] + w.slice(i));
    if (/[aeiou]/.test(w[i])) for (const v of 'aeiou') out.add(w.slice(0, i) + v + w.slice(i + 1)); if (i < w.length - 1) out.add(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2)); }
  out.delete(w); return mix([...out].filter((x) => x.length > 1 && !KNOWN.has(x)), r).slice(0, n);
}
export function extras(w, n, r = Math.random) { const a = mix([...'etaoinsrhldcumgpbkwfy'].filter((c) => !w.includes(c)), r); return a.slice(0, n); }
export function gapsOf(w, r = Math.random) { const idx = [...w].map((_, i) => i), v = idx.filter((i) => /[aeiouy]/.test(w[i])); return mix([...new Set([...mix(v, r), ...mix(idx, r)])].slice(0, Math.max(2, Math.ceil(w.length * .4))), r).sort((a, b) => a - b); }
export const answer = (d, w, ok, now) => { const s = strength(d, w); d.words[w] = [ok ? Math.min(5, s + 1) : Math.max(0, s - 1), now]; };
export const okWord = (w) => /^[a-z][a-z'’-]{0,17}[a-z]$|^[ai]$/.test(w);
// words out of typed text or a photo: numbers, bullets and labels go
export function readWords(text) {
  const out = [], skip = new Set(['name', 'date', 'spelling', 'list', 'words', 'week', 'test', 'grade', 'unit', 'lesson', 'bonus', 'challenge', 'mon', 'tue', 'wed', 'thu', 'fri']), lines = String(text).replace(/[’‘`]/g, "'").split(/[\n,;•|]+/);
  for (const line of lines) { const title = /spelling|name\s*[:_]|date\s*[:_]|week of/i.test(line);
    for (const raw of line.split(/\s+/)) { const w = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, ''), l = w.toLowerCase(); if (l.length < 2 || /\d/.test(w) || !okWord(l) || (title && skip.has(l)) || (title && lines.length > 3) || out.includes(l)) continue; out.push(l); } }
  return out.slice(0, MAX_WORDS);
}
export const empty = () => ({ words: {}, lists: {}, warm: 0, g: 1, t: 0 });
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) { if (!x) continue;
    for (const [w, v] of Object.entries(x.words || {})) if (okWord(w) && Array.isArray(v)) { const n = [Math.min(5, Math.max(0, Math.floor(+v[0]) || 0)), +v[1] || 0]; if (!o.words[w] || n[1] > o.words[w][1]) o.words[w] = n; }
    for (const [k, l] of Object.entries(x.lists || {})) { if (!/^l[a-z0-9]{3,14}$/.test(k) || !l) continue; if (l.x) o.lists[k] = { x: +l.x || 1 }; else if (!o.lists[k]?.x && (!o.lists[k] || (+l.t || 0) >= o.lists[k].t)) { const w = (Array.isArray(l.w) ? l.w : []).filter((q) => typeof q === 'string' && okWord(q)).slice(0, MAX_WORDS); if (w.length) o.lists[k] = { n: String(l.n || 'My list').slice(0, 30), w, t: +l.t || 0 }; } }
    o.warm = Math.max(o.warm, Math.floor(+x.warm) || 0); if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.g = Math.min(5, Math.max(0, Math.floor(+x.g) || 0)); } }
  const W = Object.entries(o.words); if (W.length > 1200) o.words = Object.fromEntries(W.sort((p, q) => q[1][1] - p[1][1]).slice(0, 1200));
  for (const [k] of lists(o).slice(MAX_LISTS)) delete o.lists[k];
  return o;
}
export const eggs = (d) => Math.floor(d.warm / PER_EGG);
