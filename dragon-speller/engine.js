// 🐉 Dragon Speller: words, questions and saves, with no page code (test/engine.test.mjs).
// Each word has a strength 0–5: right answers raise it and make the next question harder, misses lower it.
// Progress: { words: { <word>: [strength, when] }, lists: { <id>: { n: name, w: [words], t: made, u: changed, o: place in the order } or { x: when thrown away } },
// packs: { <code>: 🔗 shared lists, see packs.js }, cur: the list used last ('<id>' or '<code>/<id>'), mix: how many earlier words to add, warm: total warmth, g: grade (null until picked), help: letter tiles on, zap: best Lightning Round, t }.
export const GRADES = [
  ['K', 'cat dog sun hat bed pig run big red cup box fox hop map net pen sit ten top van bug jam lip mud nap pot rug web yes zip'],
  ['1st', 'ship fish shop then this that with when chin much duck back bell hill jump hand nest frog flag stop swim snack plant cake bike home game name five nose'],
  ['2nd', 'rain play green sleep boat road night light house mouse bird girl farm star storm happy funny puppy apple little water after under seven never sister winter summer party table'],
  ['3rd', 'because friend people school family animal center circle special picture monster rabbit kitchen problem weather garden finger morning yellow laughing enough thought brought believe favorite tomorrow surprise important different beautiful'],
  ['4th', 'island answer listen castle knife wrist autumn library calendar separate probably remember terrible possible invisible adventure furniture creature vacation direction attention musician electric distance language neighbor exercise business minute fortunate'],
  ['5th', 'rhythm necessary government environment restaurant temperature vegetable definitely immediately embarrass occasion parallel privilege recommend schedule mischievous conscience accommodate achievement exaggerate nuisance guarantee lightning immigrant competition civilization communicate independent ingredient knowledge'],
].map(([g, s]) => [g, s.split(' ')]);
export const PER_EGG = 12, DRAGONS = 24, MAX_WORDS = 40, MAX_LISTS = 40;
const LIST_ID = /^l[a-z0-9]{3,14}$/, MAX_PACKS = 20;
const DAY = 864e5, REST = [0, 0, 1, 3, 7, 14];   // days before a word is due again
export const strength = (d, w) => d.words[w]?.[0] || 0;
// my lists, first to last: in the order I put them, and new ones at the end
export const lists = (d) => Object.entries(d.lists).filter(([, l]) => l.w).sort((a, b) => (a[1].o || a[1].t) - (b[1].o || b[1].t) || a[1].t - b[1].t);
export function reorder(d, ids, now) { ids.forEach((k, i) => { const l = d.lists[k]; if (l?.w && l.o !== i + 1) { l.o = i + 1; l.u = now; } }); }
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export const sortNames = (d, ids) => [...ids].sort((a, b) => byName.compare(d.lists[a].n, d.lists[b].n));
export const label = (n) => (/^\d+$/.test(n) ? `List ${n}` : n);
// a round of one list plus `n` words from the lists before it (the weakest first). before: those lists' words
export function round(d, words, before, n, max = 20, r = Math.random) {
  const old = [...new Set(before)].filter((w) => !words.includes(w));
  return [...(words.length > max ? choose(d, words, max, r) : words), ...(n ? choose(d, old, n, r) : [])];
}
// 🔗 shared lists: [[id, name, [words]], …] in order
export const packLists = (d, ids) => lists(d).filter(([k]) => ids.includes(k)).map(([k, l]) => [k, l.n, l.w]);
export function cleanPack(p) {
  const l = (Array.isArray(p?.l) ? p.l : []).filter((x) => Array.isArray(x) && LIST_ID.test(x[0]) && Array.isArray(x[2])).map(([k, n, w]) => [k, String(n || 'List').slice(0, 30), w.filter((q) => typeof q === 'string' && okWord(q)).slice(0, MAX_WORDS)]).filter((x) => x[2].length).slice(0, MAX_LISTS);
  return l.length ? { n: String(p.n || 'Spelling lists').slice(0, 40), l } : null;
}
export const learned = (d) => Object.keys(d.words);
export const due = (d, now) => learned(d).filter((w) => { const [s, t] = d.words[w]; return now - t >= REST[s] * DAY; }).sort((a, b) => d.words[a][0] - d.words[b][0] || d.words[a][1] - d.words[b][1]);
const mix = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// an adventure: up to 8 words, weakest first, with a couple of strong ones for confidence
export function choose(d, words, n = 8, r = Math.random) { const by = mix(words, r).sort((a, b) => strength(d, a) - strength(d, b)); if (by.length <= n) return mix(by, r); return mix([...by.slice(0, n - 2), ...mix(by.slice(n - 2), r).slice(0, 2)], r); }
// How a word is asked. Normally it's heard and typed with no hints at all: not the letters, not even how many.
// Letter tiles are a helper for beginners, only when it's turned on, and they go away as the word gets stronger.
export const kindFor = (s, help) => (!help || s >= 3 ? 'type' : s >= 2 ? 'extra' : 'tiles');
export function extras(w, n, r = Math.random) { const a = mix([...'etaoinsrhldcumgpbkwfy'].filter((c) => !w.includes(c)), r); return a.slice(0, n); }
// how much of a try is right, from the start: "beleive" for "believe" → 3
export const rightSoFar = (w, got) => { let i = 0; while (i < got.length && got[i] === w[i]) i++; return i; };
// Learned (the count on a list) = right twice, or right once on a 📝 test. Missing it on a test means it isn't learned any more.
export const LEARNED = 2;
export const known = (d, w) => strength(d, w) >= LEARNED;
export const toLearn = (d, words) => words.filter((w) => !known(d, w));
export const answer = (d, w, ok, now, test) => { const s = strength(d, w); d.words[w] = [ok ? Math.min(5, Math.max(s + 1, test ? LEARNED : 0)) : Math.max(0, Math.min(s - 1, test ? LEARNED - 1 : 5)), now]; };
// which of a set's lists to work on: the one at i until it's learned, then the ones after it, then any before it. -1 when all are.
export function nextList(d, sets, i) { const n = sets.length; for (let k = 0; k < n; k++) { const j = (i + k) % n; if (toLearn(d, sets[j]).length) return j; } return -1; }
export const okWord = (w) => /^[a-z][a-z'’-]{0,17}[a-z]$|^[ai]$/.test(w);
// words out of typed text or a photo: numbers, bullets and labels go
export function readWords(text) {
  const out = [], skip = new Set(['name', 'date', 'spelling', 'list', 'words', 'week', 'test', 'grade', 'unit', 'lesson', 'bonus', 'challenge', 'mon', 'tue', 'wed', 'thu', 'fri']), lines = String(text).replace(/[’‘`]/g, "'").split(/[\n,;•|]+/);
  for (const line of lines) { const title = /spelling|name\s*[:_]|date\s*[:_]|week of/i.test(line);
    for (const raw of line.split(/\s+/)) { const w = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, ''), l = w.toLowerCase(); if (l.length < 2 || /\d/.test(w) || !okWord(l) || (title && skip.has(l)) || (title && lines.length > 3) || out.includes(l)) continue; out.push(l); } }
  return out.slice(0, MAX_WORDS);
}
export const empty = () => ({ words: {}, lists: {}, warm: 0, g: null, help: 0, zap: 0, t: 0, packs: {}, cur: '', mix: 0 });
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) { if (!x) continue;
    for (const [w, v] of Object.entries(x.words || {})) if (okWord(w) && Array.isArray(v)) { const n = [Math.min(5, Math.max(0, Math.floor(+v[0]) || 0)), +v[1] || 0]; if (!o.words[w] || n[1] > o.words[w][1]) o.words[w] = n; }
    for (const [k, l] of Object.entries(x.lists || {})) { if (!LIST_ID.test(k) || !l) continue; if (l.x) o.lists[k] = { x: +l.x || 1 }; else if (!o.lists[k]?.x && (!o.lists[k] || (+l.u || +l.t || 0) >= (o.lists[k].u || o.lists[k].t))) { const w = (Array.isArray(l.w) ? l.w : []).filter((q) => typeof q === 'string' && okWord(q)).slice(0, MAX_WORDS); if (w.length) o.lists[k] = { n: String(l.n || 'My list').slice(0, 30), w, t: +l.t || 0, ...(+l.u ? { u: +l.u } : {}), ...(+l.o ? { o: +l.o } : {}) }; } }
    // the newest change to a link wins; { x } is one that was taken off
    for (const [k, p] of Object.entries(x.packs || {})) { if (!/^[0-9a-f]{10}$/.test(k) || !p || (o.packs[k] && (+p.t || 0) < o.packs[k].t)) continue;
      o.packs[k] = p.x ? { x: 1, t: +p.t || 0 } : { n: String(p.n || 'Spelling lists').slice(0, 40), t: +p.t || 0, ...(p.own ? { own: 1, l: (Array.isArray(p.l) ? p.l : []).filter((q) => LIST_ID.test(q)).slice(0, MAX_LISTS), ...(p.d ? { d: 1 } : {}) } : {}) }; }
    o.warm = Math.max(o.warm, Math.floor(+x.warm) || 0); o.zap = Math.max(o.zap, Math.floor(+x.zap) || 0); if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.g = x.g == null ? null : Math.min(5, Math.max(0, Math.floor(+x.g) || 0)); o.help = x.help ? 1 : 0; o.cur = String(x.cur || '').slice(0, 30); o.mix = Math.min(20, Math.max(0, Math.floor(+x.mix) || 0)); } }
  const W = Object.entries(o.words); if (W.length > 1200) o.words = Object.fromEntries(W.sort((p, q) => q[1][1] - p[1][1]).slice(0, 1200));
  for (const [k] of lists(o).sort((a, b) => b[1].t - a[1].t).slice(MAX_LISTS)) delete o.lists[k];
  for (const [k] of Object.entries(o.packs).sort((a, b) => b[1].t - a[1].t).slice(MAX_PACKS)) delete o.packs[k];
  return o;
}
export const eggs = (d) => Math.floor(d.warm / PER_EGG);
