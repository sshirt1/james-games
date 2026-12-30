// 🎆 Firework Night: the kinds of firework, shows (record, link, save) and the ready-made shows. No DOM
// (test: node firework-night/test/engine.test.mjs). How they fly and sound is in sky.js, the screens in game.js.
//
// A show is { sc: scene number, ev: [[t, x, y, kind, color, size], …] }: t in ms, x and y from 0 to 1 across the sky.
// Kinds, colors and scenes are saved in links by their number, so only add at the end and never reorder.
const FIRST = [
  ['ball', '🎆', 'Ball'], ['flower', '🌼', 'Flower'], ['willow', '🌿', 'Willow'], ['palm', '🌴', 'Palm'], ['ring', '⭕', 'Ring'], ['heart', '❤️', 'Heart'], ['star', '⭐', 'Star'], ['smile', '😀', 'Smiley'],
  ['crackle', '✨', 'Crackle'], ['split', '❇️', 'Splitter'], ['twinkle', '💫', 'Twinkle'], ['planet', '🪐', 'Planet'], ['jelly', '🪼', 'Jellyfish'], ['butterfly', '🦋', 'Butterfly'], ['swirl', '🌀', 'Swirl'], ['cat', '🐱', 'Kitty'],
  ['bees', '🐝', 'Bees'], ['double', '🎇', 'Double'], ['fountain', '⛲', 'Fountain'], ['comets', '☄️', 'Comets'], ['finale', '💥', 'Grand finale'], ['fish', '🐟', 'Fish'], ['flag', '🌈', 'Rainbow'], ['spider', '🕸️', 'Spider'], ['strobe', '⚡', 'Flasher'], ['horsetail', '🐎', 'Horsetail'],
];
// Kinds 26 to 63 are letters, so the rest go on from 64
const MORE = [
  ['dahlia', '🌺', 'Dahlia'], ['pistil', '🎯', 'Bullseye'], ['brocade', '🏵️', 'Gold crown'], ['wiggle', '🐛', 'Wigglers'], ['spinner', '🌪️', 'Spinners'], ['multi', '🍿', 'Popcorn'], ['mine', '🌋', 'Volcano'], ['candle', '🕯️', 'Candle'], ['rapid', '🏹', 'Rapid fire'], ['waterfall', '🌊', 'Waterfall'], ['pinwheel', '🎡', 'Pinwheel'],
  ['moon', '🌙', 'Moon'], ['snow', '❄️', 'Snowflake'], ['blossom', '🌸', 'Blossom'], ['diamond', '💎', 'Diamond'], ['crown', '👑', 'Crown'], ['note', '🎵', 'Music'], ['pumpkin', '🎃', 'Pumpkin'], ['tree', '🎄', 'Tree'], ['dog', '🐶', 'Puppy'], ['bunny', '🐰', 'Bunny'], ['usa', '🇺🇸', 'US flag'], ['bolt', '🌩️', 'Lightning'], ['ghost', '👻', 'Ghost'], ['sun', '☀️', 'Sun'], ['clover', '🍀', 'Clover'], ['rocket', '🚀', 'Rocket'],
  // 💥 finales. Each is one entry in a show; what goes off is worked out by finale().
  ['fGold', '👑', 'Golden sky'], ['fRainbow', '🌈', 'Rainbow storm'], ['fUSA', '🎇', 'Red, white, blue'], ['fHearts', '💖', 'All hearts'], ['fChase', '🌊', 'Side to side'], ['fThunder', '⚡', 'Thunder'], ['fShapes', '🖼️', 'Picture party'], ['fFalls', '⛲', 'Fire falls'], ['fCandy', '🍬', 'Candy pop'],
  // added Dec 2026 (still only at the end)
  ['atom', '⚛️', 'Atom'], ['triple', '🎊', 'Three in one'], ['chameleon', '🦎', 'Color change'], ['rain', '🌧️', 'Golden rain'], ['shooting', '🌠', 'Shooting stars'], ['magic', '🪄', 'Magic'], ['confetti', '🎉', 'Confetti'], ['whistle', '📢', 'Whistlers'], ['screw', '➰', 'Corkscrew'],
  ['baseball', '⚾', 'Baseball'], ['balloon', '🎈', 'Balloon'], ['icecream', '🍦', 'Ice cream'], ['boat', '⛵', 'Sailboat'], ['house', '🏡', 'House'], ['cupcake', '🧁', 'Cupcake'], ['trophy', '🏆', 'Trophy'], ['bird', '🐦', 'Bird'], ['pizza', '🍕', 'Pizza'], ['peace', '☮️', 'Peace'],
  ['fMega', '🤯', 'Mega finale'], ['fHomer', '🏟️', 'Home run'],
  ['word', '🔤', 'Words'],   // a typed word: its text rides along in the event as a 7th item (see wordText)
  ['fChain', '🔗', 'Finales in a row'],   // only made by the 🧩 show builder and ready-made shows (see chain())
];
export const L0 = 26, M0 = 64, KINDS = []; FIRST.forEach((k, i) => { KINDS[i] = k; }); MORE.forEach((k, i) => { KINDS[M0 + i] = k; });
export const K = {}; KINDS.forEach(([k], i) => { K[k] = i; });
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?';   // letter fireworks are kinds 26 to 63
export const letterKind = (c) => { const i = LETTERS.indexOf(String(c).toUpperCase()); return i < 0 ? -1 : L0 + i; };
export const isLetter = (k) => k >= L0 && k < L0 + LETTERS.length, kindOk = (k) => !!KINDS[k] || isLetter(k), isWord = (k) => k === K.word;
// ---- 🔤 words: up to 24 letters, numbers, ! ? and spaces, in at most 2 lines ----
export const WORD_MAX = 24, WORD_CH = LETTERS + ' ';
// tidy what was typed: capitals, only the characters a firework can make, single spaces
export const wordText = (t) => String(t || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split('').filter((c) => WORD_CH.includes(c)).join('').replace(/ +/g, ' ').trim().slice(0, WORD_MAX).trim();
// the lines it's shown in: one line up to 12, otherwise split at the space nearest the middle (or in half)
export function wordLines(t) {
  if (t.length <= 12) return [t]; let best = -1; for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - t.length / 2) < Math.abs(best - t.length / 2))) best = i;
  return best > 0 ? [t.slice(0, best), t.slice(best + 1)] : [t.slice(0, Math.ceil(t.length / 2)), t.slice(Math.ceil(t.length / 2))];
}
// A basic filter, since a shared show shows its words to whoever opens the link. The lists are ROT13 so the file doesn't spell them out.
const r13 = (w) => w.replace(/[A-Z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 52) % 26 + 65));
const BAD_IN = ['SHPX', 'FUVG', 'PHAG', 'OVGPU', 'AVTTRE', 'AVTTN', 'SNTTBG', 'JUBER', 'FYHG', 'CBEA', 'NFFUBYR', 'CHFFL', 'ERGNEQ', 'ZBGURESH', 'WREXBSS', 'QVPXURNQ', 'OYBJWBO', 'GJNG', 'JNAXRE'].map(r13);
const BAD_WORD = ['NFF', 'NFFRF', 'QVPX', 'QVPXF', 'PBPX', 'PBPXF', 'SNT', 'SNTF', 'ENCR', 'FRK', 'FRKL', 'QNZA', 'URYY', 'PENC', 'CVFF', 'GVGF', 'OBBOF', 'CRAVF', 'IVNTEN', 'IVTANA', 'XVYY', 'XVYYF', 'QVR', 'UNGR', 'FGHCVQ', 'VQVBG', 'ZBEBA', 'QHZO', 'YBFRE', 'HTYL', 'SNG', 'FUHGHC', 'XXX'].map(r13);
export function wordOk(t) {
  const plain = (x) => x.replace(/0/g, 'O').replace(/1/g, 'I').replace(/3/g, 'E').replace(/4/g, 'A').replace(/5/g, 'S').replace(/7/g, 'T').replace(/[!?]/g, '');
  const w = plain(wordText(t)), joined = w.replace(/ /g, '');
  if (!joined) return false; if (BAD_IN.some((b) => joined.includes(b))) return false;
  const words = w.split(' '); for (let i = 0; i < words.length; i++) { if (BAD_WORD.includes(words[i])) return false; if (i && BAD_WORD.includes(words[i - 1] + words[i])) return false; }   // also "SHUT UP" and the like written apart
  return !BAD_WORD.includes(joined);
}
export const nameOf = (k) => (isLetter(k) ? LETTERS[k - L0] : KINDS[k][2]);
export const FINALES = [K.finale, K.fGold, K.fRainbow, K.fUSA, K.fHearts, K.fChase, K.fThunder, K.fShapes, K.fFalls, K.fCandy, K.fHomer, K.fMega], isFinale = (k) => FINALES.includes(k) || k === K.fChain;
// for the 📚 list of all of them
export const GROUPS = [['🎆 Bursts', ['ball', 'flower', 'willow', 'palm', 'dahlia', 'pistil', 'brocade', 'ring', 'double', 'spider', 'horsetail', 'swirl', 'jelly', 'atom', 'triple', 'chameleon', 'rain']], ['✨ Sparkle and pop', ['crackle', 'twinkle', 'strobe', 'split', 'multi', 'bees', 'wiggle', 'spinner', 'shooting', 'magic', 'confetti']],
  ['🖼️ Pictures', ['heart', 'star', 'smile', 'moon', 'sun', 'planet', 'cat', 'dog', 'bunny', 'butterfly', 'fish', 'flag', 'blossom', 'clover', 'snow', 'diamond', 'crown', 'note', 'bolt', 'rocket', 'usa', 'pumpkin', 'ghost', 'tree', 'baseball', 'balloon', 'icecream', 'boat', 'house', 'cupcake', 'trophy', 'bird', 'pizza', 'peace']], ['🌋 From the ground', ['fountain', 'mine', 'candle', 'rapid', 'comets', 'waterfall', 'pinwheel', 'whistle', 'screw']]].map(([n, l]) => [n, l.map((k) => K[k])]);
// [name, main, second]: a burst opens in the first color and many turn to the second
export const COLORS = [['Gold', '#ffc24a', '#ff8a1f'], ['Red', '#ff3b30', '#ff9a5c'], ['Orange', '#ff8c1a', '#ffd34d'], ['Green', '#38f06a', '#d6ff8a'], ['Aqua', '#2fe6e0', '#b8fffb'], ['Blue', '#3d7bff', '#9cc7ff'], ['Purple', '#a855ff', '#e3b3ff'], ['Pink', '#ff4fb0', '#ffc1e6'], ['White', '#fff4e0', '#cfe3ff'], ['Rainbow', '#ff4fb0', '#2fe6e0']];
export const RAINBOW = 9;
export const SCENES = [['lake', '🏞️', 'Lake'], ['city', '🏙️', 'City'], ['fair', '🎡', 'Fair'], ['chicago', '🍕', 'Chicago'], ['newyork', '🗽', 'New York'], ['sanfrancisco', '🌉', 'San Francisco'], ['washington', '🏛️', 'Washington, D.C.'], ['seattle', '☕', 'Seattle'], ['paris', '🥐', 'Paris'], ['london', '💂', 'London'], ['sydney', '🦘', 'Sydney'],
  ['ballpark', '⚾', 'Ball game'], ['beach', '🏖️', 'Beach'], ['mountains', '🏔️', 'Mountains'], ['park', '🌳', 'Town park'], ['farm', '🚜', 'Farm'], ['castle', '🏰', 'Castle']];
export const MAX = 300, MAX_MS = 5 * 60000, MAX_SHOWS = 12, FINALE_MS = 16500, MEGA_MS = 26500;
// how long a finale lasts, from its start until the last spark is gone (a 🔗 one in a row needs where it is in the row: its x, y and color)
export const finaleMs = (k, x, y, c) => (k === K.fChain ? Math.max(...chain(x, y, c).map((e) => e[0])) + (chainOf(x, y).i === chainOf(x, y).n - 1 ? 5000 : 3500) : k === K.fMega ? MEGA_MS : FINALE_MS);

// Always the same "random" numbers for the same seed, so a finale looks the same every time it's played
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- a show as text for its link: 'a', the scene, then 6 characters a firework ----
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', TICK = 20;
const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function clean(sh) {
  const ev = (Array.isArray(sh?.ev) ? sh.ev : []).filter((e) => Array.isArray(e) && e.slice(0, 6).every(Number.isFinite) && kindOk(e[3]) && e[0] >= 0 && e[0] <= MAX_MS && (!isWord(e[3]) || wordOk(e[6])))
    .map(([t, x, y, k, c, s, w]) => { const e = [Math.round(t / TICK) * TICK, cl(x, 0, 1), cl(y, 0, 1), k, cl(Math.floor(c), 0, COLORS.length - 1), cl(Math.floor(s), 0, 2)]; if (isWord(k)) e.push(wordText(w)); return e; }).sort((a, b) => a[0] - b[0]).slice(0, MAX);
  return { sc: SCENES[sh?.sc] ? +sh.sc : 0, ev };
}
// A show with words starts 'b' and has each word's letters after its firework: how many, then one character each (WORD_CH).
// One without words is still written 'a', exactly as before, so older links and saves stay as they were.
export function encode(sh) {
  const { sc, ev } = clean(sh), b = ev.some((e) => isWord(e[3])); let at = 0, s = (b ? 'b' : 'a') + A64[sc];
  for (const [t, x, y, k, c, z, w] of ev) { const d = cl(Math.round((t - at) / TICK), 0, 4095); at += d * TICK; s += A64[d >> 6] + A64[d & 63] + A64[Math.round(x * 63)] + A64[Math.round(y * 63)] + A64[k % 64] + A64[c * 3 + z + (k >= M0 ? 30 : 0)]; if (isWord(k)) s += A64[w.length] + [...w].map((ch) => A64[WORD_CH.indexOf(ch)]).join(''); }
  return s;
}
export function decode(s) {
  if (typeof s !== 'string' || !/^[ab][\w-]{7,9400}$/.test(s) || (s[0] === 'a' && !/^a[\w-]([\w-]{6}){1,300}$/.test(s))) return null;
  const n = [...s.slice(1)].map((c) => A64.indexOf(c)), ev = []; let at = 0, i = 1; if (!SCENES[n[0]]) return null;
  while (i < n.length) {
    if (i + 6 > n.length || ev.length >= MAX) return null; at += (n[i] * 64 + n[i + 1]) * TICK; const more = n[i + 5] >= 30, x = n[i + 5] - (more ? 30 : 0), c = Math.floor(x / 3), k = n[i + 4] + (more ? M0 : 0); if (!kindOk(k) || c >= COLORS.length || at > MAX_MS + 1e5) return null;   // the last character says which half of the kinds it is
    const e = [at, n[i + 2] / 63, n[i + 3] / 63, k, c, x % 3]; i += 6;
    if (isWord(k)) { if (s[0] !== 'b') return null; const len = n[i++]; if (!(len >= 1 && len <= WORD_MAX) || i + len > n.length) return null; const w = n.slice(i, i + len).map((q) => WORD_CH[q]); if (w.some((q) => q == null)) return null; i += len; e.push(w.join('')); if (!wordOk(e[6])) continue; }   // a word that isn't allowed is just left out
    ev.push(e);
  }
  return { sc: n[0], ev };
}
export const lengthOf = (ev) => (ev.length ? Math.max(...ev.map((e) => e[0] + (isFinale(e[3]) ? finaleMs(e[3], e[1], e[2], e[4]) : [K.fountain, K.waterfall, K.pinwheel, K.candle, K.whistle, K.screw, K.word].includes(e[3]) ? 6500 : 3500))) : 0);

// ---- 💥 the grand finale: faster and faster, bigger and bigger, then a wall of gold ----
// The seed comes from where and in which color it was set off, so nothing more has to go in the link.
export function finale(x, y, color, kind = K.finale) {
  if (kind === K.fChain) return chain(x, y, color);
  if (kind !== K.finale) return special(x, y, color, kind);
  const r = rng(Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + 7), ev = [], add = (t, a, b, k, c, s) => ev.push([Math.round(t), a, b, k, c, s]), P = (a) => a[Math.floor(r() * a.length)];
  const col = () => (color === RAINBOW ? Math.floor(r() * 8) : r() < .6 ? color : P([0, 8, color]));
  for (let k = 0; k < 6; k++) { add(k * 130, .08 + k * .168, .55, K.comets, col(), 0); add(k * 90 + 200, .1 + k * .16, 1, K.fountain, 0, 1); }
  let t = 1100, gap = 430;
  while (t < 9300) { const big = t / 9300; add(t, .08 + r() * .84, .1 + r() * .45, P([K.ball, K.ball, K.flower, K.flower, K.ring, K.crackle, K.twinkle, K.double, K.split, K.palm]), col(), r() < big * .7 ? 2 : 1); t += gap * (.6 + r() * .8); gap = Math.max(115, gap * .955); }
  for (const [a, b, d] of [[.5, .2, 0], [.2, .27, 160], [.8, .27, 230], [.35, .12, 480], [.65, .12, 540]]) add(9900 + d, a, b, K.crackle, 8, 2);
  for (const [a, b, d] of [[.5, .16, 0], [.24, .22, 170], [.76, .22, 240], [.08, .3, 400], [.92, .3, 460], [.5, .32, 620]]) add(11100 + d, a, b, K.willow, 0, 2);
  return grow(ev, Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + 7);
}
// Kinds that go up from the ground (they don't care how high they were set off)
const LOW = () => [K.fountain, K.mine, K.candle, K.rapid, K.comets, K.waterfall, K.pinwheel, K.whistle, K.screw];
// Every finale (since Dec 2026) ends bigger: its own fireworks come faster and faster all over the sky,
// then one last row of giant ones right across. Nothing it had before changes; this only adds to it.
function grow(ev, seed) {
  const r = rng(seed * 31 + 99991), P = (a) => a[Math.floor(r() * a.length)], air = ev.filter((e) => !LOW().includes(e[3])), end = Math.max(...ev.map((e) => e[0])), out = [...ev], add = (t, a, b, k, c, s) => out.push([Math.round(t), a, b, k, c, s]);
  let t = end - 3800, g = 150; while (t < end + 250) { const e = P(air); add(t, .04 + r() * .92, .08 + r() * .5, e[3], e[4], r() < .55 ? 2 : 1); t += g * (.6 + r() * .8); g = Math.max(48, g * .94); }
  const last = air.slice(-7), T = end + 750;
  for (let i = 0; i < 9; i++) { const e = last[i % last.length]; add(T + Math.abs(i - 4) * 80, .05 + .9 * i / 8, .14 + .1 * Math.abs(i - 4) / 4, e[3], e[4], 2); }
  for (let i = 0; i < 7; i++) add(T + 520 + i * 40, .1 + .8 * i / 6, .3 + (i % 2) * .1, K.crackle, 8, 2);
  return out.sort((a, b) => a[0] - b[0]);
}
// The other finales. They all build up, then end with one huge moment.
function special(x, y, color, kind) {
  const r = rng(Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + kind * 977), ev = [], add = (t, a, b, k, c, s) => ev.push([Math.round(t), a, b, k, c, s]), P = (a) => a[Math.floor(r() * a.length)], any = () => Math.floor(r() * 8);
  const build = (from, to, gap, last, f) => { let t = from, g = gap; const step = (last / gap) ** (1 / Math.max(1, (to - from) / ((gap + last) / 2))); let i = 0; while (t < to) { f(t, (t - from) / (to - from), i++); t += g * (.75 + r() * .5); g = Math.max(last, g * step); } };
  const wall = (t, k, c, s = 2, n = 5) => { for (let i = 0; i < n; i++) add(t + Math.abs(i - (n - 1) / 2) * 120, .1 + .8 * i / (n - 1), .17 + .12 * Math.abs(i - (n - 1) / 2) / (n / 2), k, typeof c === 'function' ? c(i) : c, s); };
  if (kind === K.fGold) { wall(0, K.fountain, 0, 2, 6); build(700, 8200, 520, 170, (t, v) => add(t, .06 + r() * .88, .12 + r() * .4, P([K.brocade, K.willow, K.horsetail, K.palm, K.crackle]), P([0, 0, 0, 8]), r() < v * .6 ? 2 : 1)); wall(8700, K.strobe, 8, 1); wall(9900, K.brocade, 0); wall(11300, K.willow, 0, 2, 6); }
  else if (kind === K.fRainbow) { const C = [1, 2, 0, 3, 4, 5, 6, 7]; for (let k = 0; k < 8; k++) add(k * 180, .06 + k * .125, 1, K.mine, C[k], 2); build(1700, 5200, 300, 180, (t, v, i) => add(t, .06 + (i % 8) * .125, .3 - .12 * Math.sin((i % 8) / 7 * Math.PI), K.dahlia, C[i % 8], 1)); build(5300, 9000, 220, 120, (t) => add(t, .06 + r() * .88, .1 + r() * .45, P([K.ball, K.pistil, K.flower, K.ring, K.swirl]), P([any(), RAINBOW]), 1)); add(9500, .5, .3, K.flag, RAINBOW, 2); wall(10900, K.flower, RAINBOW); wall(11700, K.dahlia, (i) => C[i], 2, 7); }
  else if (kind === K.fUSA) { const C = [1, 8, 5]; for (let k = 0; k < 6; k++) add(k * 200, .1 + k * .16, 1, K.candle, C[k % 3], 1); build(1200, 8600, 460, 150, (t, v, i) => add(t, .08 + r() * .84, .1 + r() * .42, P([K.ball, K.dahlia, K.pistil, K.star, K.crackle, K.brocade]), C[i % 3], r() < v * .6 ? 2 : 1)); add(9200, .5, .28, K.usa, 1, 2); wall(11000, K.flower, (i) => C[i % 3], 2, 6); wall(11900, K.crackle, 8, 2, 4); }
  else if (kind === K.fHearts) { build(0, 7600, 620, 260, (t, v, i) => add(t, .1 + r() * .8, .14 + r() * .32, i % 3 === 2 ? P([K.ball, K.flower, K.blossom]) : K.heart, P([1, 7, 7, 6]), r() < .3 + v * .4 ? 2 : 1)); for (let k = 0; k < 7; k++) add(8300 + k * 170, .08 + k * .14, .2 + (k % 2) * .16, K.heart, k % 2 ? 1 : 7, 1); add(10200, .5, .26, K.heart, 1, 2); wall(11200, K.brocade, 7, 2, 4); add(12000, .5, .24, K.heart, 7, 2); }
  else if (kind === K.fChase) { for (let run = 0; run < 5; run++) for (let k = 0; k < 9; k++) { const u = k / 8; add(run * 1500 + k * (130 - run * 12), run % 2 ? .95 - u * .9 : .05 + u * .9, run < 2 ? 1 : .22 + .14 * Math.sin(u * Math.PI * 2), run === 0 ? K.mine : run === 1 ? K.rapid : P([K.ball, K.dahlia]), color === RAINBOW ? k % 8 : color, run < 2 ? 1 : 0); } for (let k = 0; k < 6; k++) { add(8000 + k * 240, .05 + k * .09, .3 - k * .03, K.flower, color === RAINBOW ? k : color, 1); add(8000 + k * 240, .95 - k * .09, .3 - k * .03, K.flower, color === RAINBOW ? k : color, 1); } add(9900, .5, .22, K.brocade, 0, 2); wall(11200, K.dahlia, color, 2, 6); wall(11900, K.willow, 0, 2, 4); }
  else if (kind === K.fThunder) { build(0, 4200, 700, 260, (t) => add(t, .1 + r() * .8, .12 + r() * .35, P([K.strobe, K.crackle, K.bolt]), P([8, 8, 0]), 1)); for (let b = 0; b < 4; b++) for (let k = 0; k < 6; k++) add(4600 + b * 1150 + k * 60, .08 + r() * .84, .1 + r() * .42, P([K.crackle, K.strobe, K.multi]), P([8, 0, 5]), b > 1 ? 2 : 1); wall(9900, K.crackle, 8, 2, 6); wall(10800, K.multi, 8, 2, 5); wall(11800, K.crackle, 0, 2, 7); }
  else if (kind === K.fShapes) { const S = [K.smile, K.star, K.heart, K.cat, K.dog, K.bunny, K.butterfly, K.moon, K.sun, K.crown, K.note, K.diamond, K.blossom, K.clover, K.rocket, K.fish].sort(() => r() - .5); S.slice(0, 11).forEach((k, i) => add(i * (760 - i * 28), [.25, .75, .5][i % 3] + (r() - .5) * .16, .2 + r() * .2, k, any(), 1)); build(1000, 8300, 700, 300, (t) => add(t, r(), .3 + r() * .3, P([K.ball, K.twinkle, K.ring]), any(), 0)); [[.18, .3], [.5, .2], [.82, .3]].forEach(([a, b], i) => add(9000 + i * 260, a, b, S[11 + i], any(), 2)); add(10900, .5, .28, K.smile, 0, 2); wall(11700, K.flower, any, 2, 6); }
  else if (kind === K.fFalls) { add(0, .5, .3, K.waterfall, 0, 2); wall(400, K.fountain, 0, 1, 4); build(1500, 8000, 560, 220, (t) => add(t, .08 + r() * .84, .1 + r() * .22, P([K.horsetail, K.willow, K.palm, K.ball]), color === RAINBOW ? any() : P([color, 0]), 1)); add(6000, .5, .24, K.waterfall, 8, 2); wall(8700, K.mine, 0, 2, 7); wall(9900, K.horsetail, 0, 2, 6); wall(11300, K.willow, 0, 2, 6); }
  else if (kind === K.fMega) {
    // 🤯 the mega finale: a line of fire, then faster and faster, side to side, then the whole sky at once, for seconds
    const col = (k) => (color === RAINBOW ? (k ?? any()) % 8 : r() < .5 ? color : P([any(), 8, 0])), AIR = [K.ball, K.flower, K.dahlia, K.pistil, K.ring, K.crackle, K.twinkle, K.double, K.split, K.palm, K.willow, K.brocade, K.strobe, K.chameleon, K.atom, K.confetti, K.horsetail, K.rain];
    for (let k = 0; k < 10; k++) { add(k * 110, .05 + k * .1, 1, K.mine, col(k), 1); add(400 + k * 90, .05 + k * .1, 1, K.fountain, 0, 2); }
    for (let k = 0; k < 8; k++) add(1000 + k * 120, .06 + k * .125, .5, K.comets, col(k), 1);
    build(1900, 9600, 320, 75, (t, v) => add(t, .04 + r() * .92, .07 + r() * .5, P(AIR), col(), r() < .3 + v * .5 ? 2 : 1));
    for (let run = 0; run < 4; run++) for (let k = 0; k < 12; k++) { const u = k / 11; add(9900 + run * 720 + k * 45, run % 2 ? .96 - u * .92 : .04 + u * .92, .13 + run * .07 + .06 * Math.sin(u * Math.PI * 2), P([K.dahlia, K.ball, K.pistil, K.chameleon]), col(k), 1); }
    for (let k = 0; k < 9; k++) add(12700 + k * 70, .05 + k * .1125, 1, P([K.mine, K.rapid]), col(k), 2);
    build(13000, 19600, 70, 22, (t) => add(t, r(), .05 + r() * .6, P(AIR), col(), r() < .6 ? 2 : 1));
    wall(20000, K.brocade, 0, 2, 11); wall(20800, K.crackle, 8, 2, 11); wall(21500, K.willow, 0, 2, 13); wall(21650, K.dahlia, (i) => col(i), 2, 9);
    for (let k = 0; k < 16; k++) add(22300 + k * 35, r(), .1 + r() * .45, K.crackle, P([8, 0]), 2);
    return ev.sort((a, b) => a[0] - b[0]);
  }
  else if (kind === K.fHomer) {
    // ⚾ home run: the crack of the bat, the ball flies out, the crowd goes wild in red, white and blue
    const C = [1, 8, 5];
    add(0, .2, .62, K.strobe, 8, 0); add(150, .24, .58, K.shooting, 8, 1); add(1100, .5, .3, K.baseball, 8, 2);
    for (let k = 0; k < 6; k++) add(1900 + k * 150, .1 + k * .16, 1, K.candle, C[k % 3], 1);
    build(2400, 8200, 520, 170, (t, v, i) => add(t, .08 + r() * .84, .1 + r() * .42, i % 6 === 5 ? K.baseball : P([K.ball, K.star, K.pistil, K.dahlia, K.crackle, K.chameleon]), C[i % 3], r() < v * .6 ? 2 : 1));
    for (const [a, d] of [[.2, 0], [.5, 220], [.8, 440]]) add(8700 + d, a, .26, K.star, C[d / 220], 2);
    add(9800, .5, .28, K.trophy, 0, 2); wall(10900, K.dahlia, (i) => C[i % 3], 2, 7); wall(11700, K.crackle, 8, 2, 5);
  }
  else { const C = [7, 4, 6, 3]; build(0, 8400, 420, 130, (t, v, i) => add(t, .06 + r() * .88, .12 + r() * .44, P([K.multi, K.swirl, K.pistil, K.spinner, K.wiggle, K.twinkle]), C[i % 4], r() < v * .4 ? 2 : r() < .5 ? 1 : 0)); wall(9000, K.multi, (i) => C[i % 4], 2, 6); wall(10300, K.swirl, RAINBOW, 2, 4); wall(11400, K.pistil, (i) => C[i % 4], 2, 7); }
  return grow(ev, Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + kind * 977);
}
// ---- 🔗 finales in a row: one long finale that keeps getting bigger (since Dec 30, 2026) ----
// Each finale in the row is one fChain entry: x is which finale (its place in FINALES, so FINALES only grows at the end), and y is
// (its place in the row × 8 + how many there are − 1) / 63. Each one is a new mix, even of the same finale. After the first, a finale
// skips its slow start and takes over while the last one is still going, the sky fills up more and more all the way through, and only
// the last one has the big ending, with more on top the longer the row. No older show has this kind, so nothing in them changes.
export const CHAIN_MAX = 8;
export const chainOf = (x, y) => { const q = Math.round(y * 63); return { f: FINALES[Math.round(x * 63)], i: q >> 3, n: (q & 7) + 1 }; };
export const chainEvent = (t, f, i, n, c) => [t, FINALES.indexOf(f) / 63, (i * 8 + n - 1) / 63, K.fChain, c, 2];
// [where its slow start is over, where its big ending starts]
const PARTS = { finale: [1100, 9800], fGold: [700, 8650], fRainbow: [1700, 9450], fUSA: [1200, 9150], fHearts: [1500, 8250], fChase: [1500, 9850], fThunder: [900, 9850], fShapes: [1000, 8950], fFalls: [1500, 8650], fCandy: [800, 8950], fHomer: [1900, 8650], fMega: [1900, 19950] };
const OVERLAP = 900, chains = new Map();
export function chain(x, y, color) {
  const key = `${Math.round(x * 63)},${Math.round(y * 63)},${color}`; if (chains.has(key)) return chains.get(key);
  const { f, i, n } = chainOf(x, y); if (f == null || i >= n) return finale(.5, .3, color);
  const full = finale(((i * 23 + n * 7 + 5) % 64) / 63, ((i * 11 + n * 3 + 9) % 64) / 63, color, f), [a, b] = PARTS[KINDS[f][0]], last = i === n - 1;
  const r = rng(Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + 31337), out = [], add = (t, p, q, k, c, s) => out.push([Math.round(t), p, q, k, c, s]);
  const from = i ? a + (b - a) * .25 : 0, sp = Math.max(.85, 1 - .04 * i), T = (t) => (Math.min(t, b) - from) * sp + Math.max(0, t - b);   // later ones start with the build already going, and go faster
  for (const e of full) if (e[0] >= from && (last || e[0] < b)) add(T(e[0]), e[1], e[2], e[3], e[4], e[5] < 2 && r() < .15 + .45 * (i + 1) / n ? 2 : e[5]);
  // the sky never empties: more and more of this finale's own fireworks, all the way through the row
  const air = full.filter((e) => !LOW().includes(e[3])), stop = last ? T(b) : Math.max(...out.map((e) => e[0])) + OVERLAP;
  if (i) for (let k = 0; k < 7; k++) { const e = air[Math.floor(r() * air.length)]; add(Math.abs(k - 3) * 90, .06 + .88 * k / 6, .16 + .1 * Math.abs(k - 3) / 3, e[3], e[4], 2); }   // each new one comes in with a wave right across
  // the sky never empties: wherever this finale alone would have fewer, more of its own fireworks, more and more all the way through the row
  for (let t = i ? 0 : 1500; t < stop; t += 400) {
    const p = (i + t / stop) / n, want = Math.round((3 + 6 * p) * (.8 + r() * .4)) - out.filter((e) => e[0] >= t && e[0] < t + 400).length;
    for (let k = 0; k < want; k++) { const e = air[Math.floor(r() * air.length)]; add(t + r() * 400, .04 + r() * .92, .07 + r() * .5, e[3], e[4], r() < .2 + .6 * p ? 2 : 1); }
  }
  if (last && n > 1) {   // and after the last one's own ending, everything at once, more for a longer row
    const E0 = Math.max(...out.map((e) => e[0])) + 650, kinds = [...new Set(air.map((e) => e[3]))], col = () => (color === RAINBOW ? Math.floor(r() * 8) : r() < .6 ? color : 8);
    for (let k = 0; k < 10 + 6 * n; k++) add(E0 + r() * 1500, .03 + r() * .94, .06 + r() * .5, kinds[Math.floor(r() * kinds.length)], col(), 2);
    for (let k = 0; k < 11; k++) add(E0 + 1800 + Math.abs(k - 5) * 70, .04 + .92 * k / 10, .13 + .1 * Math.abs(k - 5) / 5, K.brocade, 0, 2);
    for (let k = 0; k < 13; k++) add(E0 + 2700 + k * 30, .04 + .92 * k / 12, .2 + (k % 3) * .08, K.crackle, 8, 2);
    if (n > 2) for (let k = 0; k < 13; k++) add(E0 + 3400 + Math.abs(k - 6) * 60, .04 + .92 * k / 12, .12, K.willow, 0, 2);
  }
  const ev = out.sort((p, q) => p[0] - q[0]); chains.set(key, ev); return ev;
}
// a row of finales as show entries, starting at t: each one starts just before the one before it is done
export function chainRow(fins, c, t = 0) {
  const ev = []; fins = fins.slice(0, CHAIN_MAX);
  for (const [i, f] of fins.entries()) { const e = chainEvent(t, f, i, fins.length, c); ev.push(e); t += finaleMs(K.fChain, e[1], e[2], c) - 3500 - OVERLAP; }
  return ev;
}
// ---- 🎇 a ready-made show, a new one every time (about a minute) ----
export function readyMade(seed) {
  const r = rng(seed), ev = [], P = (a) => a[Math.floor(r() * a.length)], add = (t, x, y, k, c, s = 1) => ev.push([t, x, y, k, c, s]); let t = 300;
  const shapes = [K.heart, K.star, K.smile, K.butterfly, K.cat, K.fish, K.planet, K.jelly, K.dog, K.moon, K.crown, K.blossom, K.rocket, K.note, K.sun, K.bunny, K.baseball, K.balloon, K.icecream, K.cupcake, K.trophy, K.bird, K.boat].sort(() => r() - .5);
  const acts = [
    () => { const c = P([1, 3, 5, 6, 7]); for (const x of [.5, .28, .72, .14, .86]) { add(t, x, .3 + Math.abs(x - .5) * .3, P([K.ball, K.flower]), c, x === .5 ? 2 : 1); t += 420; } t += 1500; },
    () => { for (let k = 0; k < 5; k++) add(t + k * 120, .15 + k * .175, 1, K.fountain, 0, 1); for (let k = 0; k < 6; k++) add(t + 700 + k * 480, k % 2 ? .75 : .25, .25 + r() * .15, K.twinkle, Math.floor(r() * 8), 1); t += 4800; },
    () => { for (const [k, x] of [[0, .5], [1, .27], [2, .73]]) { add(t, x, k ? .32 : .24, shapes[k], [7, 0, 4][k], 2); t += 1300; } t += 1100; },
    () => { const c = P([1, 5, 6]); for (let k = 0; k < 9; k++) { add(t, .1 + k * .1, .2 + .18 * Math.abs(4 - k) / 4, K.ring, k % 2 ? c : 8, 0); t += 210; } t += 1600; },
    () => { for (const x of [.3, .7, .5]) { add(t, x, .24, K.palm, 0, 2); add(t + 200, 1 - x, .4, K.crackle, 8, 1); t += 1000; } t += 1500; },
    () => { for (const [k, x] of [[3, .3], [4, .7], [5, .5]]) { add(t, x, .28, shapes[k], [2, 6, 3][k - 3], 2); t += 1400; } t += 800; },
    () => { for (const [k, x] of [[K.bees, .3], [K.swirl, .7], [K.split, .5], [K.double, .25], [K.double, .75]]) { add(t, x, .28 + r() * .1, k, Math.floor(r() * 8), 2); t += 850; } t += 1500; },
    () => { for (const x of [.5, .22, .78]) { add(t, x, .2, K.willow, 0, 2); t += 700; } t += 2600; },
    () => { for (const [k, x] of [[K.atom, .3], [K.magic, .7], [K.shooting, .5], [K.triple, .5]]) { add(t, x, .26 + r() * .08, k, Math.floor(r() * 9), 2); t += 1150; } t += 1200; },
    () => { add(t, .3, 1, K.screw, 0, 1); add(t + 300, .7, 1, K.whistle, RAINBOW, 1); add(t + 2600, .5, .25, K.rain, 0, 2); add(t + 3600, .3, .3, K.confetti, RAINBOW, 1); add(t + 3900, .7, .3, K.chameleon, Math.floor(r() * 8), 1); t += 6200; }];
  acts.splice(4, 0, () => { add(t, .5, .3, K.waterfall, 0, 1); for (let k = 0; k < 4; k++) add(t + 900 + k * 700, .2 + k * .2, .22, K.dahlia, P([1, 4, 6, 7]), 1); t += 5000; }, () => { add(t, .25, 1, K.candle, 1, 1); add(t, .75, 1, K.candle, 5, 1); add(t + 1800, .5, 1, K.rapid, RAINBOW, 2); for (const x of [.3, .7]) add(t + 3000, x, .25, P([K.brocade, K.strobe, K.multi]), 0, 1); t += 5600; });
  for (const a of acts) a(); ev.push(...chainRow(FINALES.filter((k) => k !== K.fMega).sort(() => r() - .5).slice(0, 2), RAINBOW, t)); return { sc: Math.floor(r() * SCENES.length), ev };
}

// ---- 🧩 the show builder: a show made as a list of steps, each a group of fireworks, spaced out by itself ----
// A step is { g: group name, c: color (-1 for the group's own), gap: how long after the step before (GAPS), w: the text for a word,
// k: the kind for 'one' (three across) and 'fin' (a finale) }. buildShow() turns the steps into an ordinary show, so it plays, saves
// and shares like any other. The steps are only kept on this device, to go on building later.
const ACROSS = (k, c, s = 1) => [[0, .22, .3, k, c, s], [380, .78, .3, k, c, s], [760, .5, .24, k, c, s]];
const at = (i, n) => .08 + .84 * i / Math.max(1, n - 1);
export const COMBOS = [
  ['open', '🎆', 'Opening row', 5, (c) => [0, 1, 2, 3, 4].map((i) => [i * 260, at(i, 5), .32 - .1 * Math.sin(i / 4 * Math.PI), K.ball, c, 1])],
  ['hearts', '❤️', 'Three hearts', 7, (c) => [[0, .5, .24, K.heart, c, 2], [600, .22, .34, K.heart, c, 1], [900, .78, .34, K.heart, c, 1]]],
  ['faces', '😀', 'Picture trio', -1, (c) => [[0, .25, .3, K.smile, c < 0 ? 0 : c, 1], [700, .75, .3, K.star, c < 0 ? 2 : c, 1], [1400, .5, .24, K.balloon, c < 0 ? 1 : c, 2]]],
  ['curtain', '🌿', 'Gold curtain', 0, (c) => [...[.15, .38, .62, .85].map((x, i) => [i * 220, x, .2, K.willow, c, 1]), [1100, .5, .22, K.rain, c, 2]]],
  ['fountains', '⛲', 'Fountain line', 0, (c) => [.1, .3, .5, .7, .9].map((x, i) => [i * 150, x, 1, K.fountain, c, 1])],
  ['arc', '🌈', 'Rainbow arc', -1, (c) => [1, 2, 0, 3, 4, 5, 6, 7].map((q, i) => [i * 170, at(i, 8), .34 - .16 * Math.sin(i / 7 * Math.PI), K.dahlia, c < 0 ? q : c, 1])],
  ['chase', '🏹', 'Side to side', 5, (c) => [...Array(8)].flatMap((_, i) => [[i * 110, at(i, 8), .3, K.ball, c, 0], [1000 + i * 110, at(7 - i, 8), .2, K.ball, c, 0]])],
  ['crackle', '✨', 'Crackle pops', 8, (c) => [[0, .3, .25, K.crackle, c, 1], [250, .7, .25, K.crackle, c, 1], [700, .5, .18, K.strobe, c, 2]]],
  ['rings', '⭕', 'Ring stack', 6, (c) => [[0, .5, .36, K.ring, c, 1], [350, .5, .26, K.ring, c, 1], [700, .5, .16, K.planet, c, 1]]],
  ['magic', '🪄', 'Magic trick', 6, (c) => [[0, .3, .28, K.atom, c, 1], [600, .7, .28, K.magic, c, 1], [1300, .5, .2, K.shooting, c, 2]]],
  ['ground', '🌋', 'Ground show', 1, (c) => [[0, .2, 1, K.mine, c, 1], [0, .8, 1, K.mine, c, 1], [500, .5, 1, K.mine, c, 2], [900, .35, 1, K.candle, c, 1], [900, .65, 1, K.candle, c, 1]]],
  ['wheels', '🎡', 'Pinwheels', 9, (c) => [[0, .25, .5, K.pinwheel, c, 1], [300, .75, .5, K.pinwheel, c, 1], [800, .5, .3, K.swirl, c, 1]]],
  ['falls', '🌊', 'Waterfall', 0, (c) => [[0, .5, .3, K.waterfall, c, 1], [1200, .25, .22, K.dahlia, c < 0 ? 4 : c, 1], [1500, .75, .22, K.dahlia, c < 0 ? 4 : c, 1]]],
  ['usa', '🇺🇸', 'Red, white, blue', -1, (c) => [[0, .25, .3, K.star, c < 0 ? 1 : c, 1], [300, .5, .26, K.star, c < 0 ? 8 : c, 1], [600, .75, .3, K.star, c < 0 ? 5 : c, 1], [1300, .5, .2, K.usa, 1, 2]]],
  ['party', '🎉', 'Party time', 9, (c) => [[0, .25, .3, K.confetti, c, 1], [400, .75, .3, K.chameleon, c < 0 || c === 9 ? 3 : c, 1], [900, .5, .22, K.triple, c, 2]]],
  ['spin', '➰', 'Twisters', 4, (c) => [[0, .3, 1, K.screw, c, 1], [600, .7, 1, K.whistle, c, 1], [1600, .5, .25, K.spinner, c, 1]]],
];
export const GAPS = [['🤝', 'Together', 0], ['🐇', 'Quick', 600], ['🚶', 'Normal', 1500], ['🐢', 'Wait', 3000]];
// what one step sets off, from the moment it starts
export function stepEvents(st) {
  const c = Number.isInteger(st.c) && st.c >= -1 && st.c < COLORS.length ? st.c : -1, own = (d) => (c < 0 ? d : c);
  if (st.g === 'word') { const w = wordText(st.w); return w && wordOk(w) ? [[0, .5, .26, K.word, own(9), 1, w]] : []; }
  if (st.g === 'fin') return isFinale(st.k) ? [[0, .5, .3, st.k, own(9), 2]] : [];
  if (st.g === 'one') return kindOk(st.k) && !isFinale(st.k) && !isWord(st.k) ? ACROSS(st.k, own([K.willow, K.rain, K.brocade, K.fountain, K.palm, K.horsetail].includes(st.k) ? 0 : 9)) : [];
  const g = COMBOS.find((x) => x[0] === st.g); if (!g) return [];
  return g[4](c < 0 ? g[3] : c).map(([t, x, y, k, q, s]) => [t, x, y, k, q < 0 ? 9 : q, s]);
}
const LONG = () => [K.fountain, K.waterfall, K.pinwheel, K.candle, K.whistle, K.screw, K.mine];
// how long a step is busy: after its last launch, the time to fly up and burst (or longer for the ones on the ground)
const busy = (ev) => (ev.length ? Math.max(...ev.map((e) => e[0] + (isFinale(e[3]) ? finaleMs(e[3], e[1], e[2], e[4]) - 3500 : LONG().includes(e[3]) ? 3000 : isWord(e[3]) ? 2200 : 1300))) : 0);
// Finales right after each other join into one long finale (chain()): their gap is left out and each starts as the one before ends.
export const chained = (steps, i) => steps[i]?.g === 'fin' && steps[i - 1]?.g === 'fin' && isFinale(steps[i].k) && isFinale(steps[i - 1].k);
export function buildShow(steps, sc = 0) {
  const ev = [], starts = []; let start = 300, end = 300;
  for (const [i, st] of steps.entries()) {
    let e = stepEvents(st); const gap = GAPS[st.gap] ? st.gap : 2, link = chained(steps, i);
    if (st.g === 'fin' && e.length && (link || chained(steps, i + 1))) {   // its place in its row of finales (a row longer than CHAIN_MAX starts a new one)
      let s0 = i; while (chained(steps, s0)) s0--; let z = i; while (chained(steps, z + 1)) z++;
      const a = s0 + Math.floor((i - s0) / CHAIN_MAX) * CHAIN_MAX; z = Math.min(z, a + CHAIN_MAX - 1);
      e = [chainEvent(0, st.k, i - a, z - a + 1, e[0][4])];
    }
    if (i) start = link && e[0]?.[3] === K.fChain && Math.round(e[0][2] * 63) >> 3 ? end - OVERLAP : gap === 0 ? start : end + GAPS[gap][2]; starts.push(start);
    for (const x of e) ev.push([start + x[0], ...x.slice(1)]); end = Math.max(end, start + busy(e));
  }
  return { show: clean({ sc, ev }), starts, count: ev.length };
}
// ✨ a good next step, from what's there so far: never the same as the last two, ground and sky taking turns, a finale to end
const FIRST_STEPS = ['open', 'fountains', 'arc', 'ground'];
export function suggest(steps, r = Math.random) {
  const P = (a) => a[Math.floor(r() * a.length)], last = steps.slice(-2).map((s) => s.g);
  if (!steps.length) return { g: P(FIRST_STEPS), c: -1, gap: 2 };
  const pool = COMBOS.map((c) => c[0]).filter((g) => !last.includes(g) && !steps.slice(-6).some((s) => s.g === g)); return { g: P(pool.length ? pool : COMBOS.map((c) => c[0])), c: -1, gap: P([1, 2, 2, 2, 3]) };
}
// ✨ a whole show to start from: about 8 groups, then 2 or 3 different finales in a row, for one long ending
export function suggestShow(r = Math.random) {
  const out = []; for (let i = 0; i < 8; i++) out.push(suggest(out, r));
  const fins = FINALES.filter((k) => k !== K.fMega).sort(() => r() - .5).slice(0, r() < .5 ? 2 : 3); if (r() < .3) fins[fins.length - 1] = K.fMega;
  for (const k of fins) out.push({ g: 'fin', k, c: -1, gap: 2 }); return out;
}

// ---- saved shows: { shows: { <id>: { n: number, s: text, t: when, m: its name, mt: when it was named } or { x: when } once thrown away } } ----
// A name is only kept in the save, never in a link. The newest name wins when two devices differ; an empty name with mt means it was taken off.
export const NAME_MAX = 24;
export const showName = (t) => Array.from(String(t || '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('').trim();
export const nameOk = (t) => !!t && wordOk(t);   // needs a letter or a number, and the same word filter as 🔤 words
export const showTitle = (v) => v.m || `Show ${v.n}`;
export const empty = () => ({ shows: {} });
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) for (const [k, v] of Object.entries(x?.shows || {})) {
    if (!/^[a-z0-9]{4,16}$/.test(k) || !v) continue;
    if (v.x) { o.shows[k] = { x: +v.x || 1 }; continue; }
    if (o.shows[k]?.x || !decode(v.s)) continue;
    const was = o.shows[k], e = { n: Math.floor(+v.n) || 1, s: v.s, t: +v.t || 0 }, mt = +v.mt || 0, m = showName(v.m);
    if (was?.mt > mt) { if (was.m) e.m = was.m; e.mt = was.mt; } else if (mt) { if (nameOk(m)) e.m = m; e.mt = mt; }
    o.shows[k] = e;
  }
  for (const [k] of list(o).slice(MAX_SHOWS)) delete o.shows[k];
  for (const k of Object.keys(o.shows).filter((i) => o.shows[i].x).sort((p, q) => o.shows[q].x - o.shows[p].x).slice(60)) delete o.shows[k];
  return o;
}
export const list = (d) => Object.entries(d.shows).filter(([, v]) => v.s).sort((a, b) => b[1].t - a[1].t);

// ---- the pictures, as points from -1 to 1 (y down): [x, y, which color: 0 the picked one, 1 the second, or a color name] ----
const line = (f, n, c = 0) => Array.from({ length: n }, (_, i) => [...f(i / n), c]), TAU = Math.PI * 2;
const circ = (cx, cy, rx, n, c, ry = rx) => line((u) => [cx + rx * Math.cos(u * TAU), cy + ry * Math.sin(u * TAU)], n, c);
const poly = (pts, n, c = 0, shut = true) => { const P = shut ? [...pts, pts[0]] : pts, len = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), all = len.reduce((a, b) => a + b, 0), out = []; for (let k = 0; k < n; k++) { let d = (k / (shut ? n : n - 1)) * all, i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const u = Math.min(1, d / len[i]); out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u, c]); } return out; };
export const PICTURES = {
  heart: () => line((u) => { const t = u * TAU; return [Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16.5]; }, 64),
  star: () => poly(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU - Math.PI / 2, r = i % 2 ? .42 : 1; return [r * Math.cos(a), r * Math.sin(a)]; }), 70),
  smile: () => [...circ(0, 0, 1, 58, 0), ...circ(-.36, -.28, .1, 7, 1, .16), ...circ(.36, -.28, .1, 7, 1, .16), ...line((u) => { const a = Math.PI * (.13 + .74 * u); return [.6 * Math.cos(a), .02 + .6 * Math.sin(a)]; }, 21, 1)],
  cat: () => [...line((u) => { const a = -.2 + u * (Math.PI + .4); return [.86 * Math.cos(a), .12 + .74 * Math.sin(a)]; }, 38), ...poly([[-.86, -.02], [-.8, -.86], [-.34, -.52], [.34, -.52], [.8, -.86], [.86, -.02]], 40, 0, false), ...circ(-.35, .02, .09, 7, 1, .15), ...circ(.35, .02, .09, 7, 1, .15), ...circ(0, .3, .06, 5, '#ff4fb0'),
    ...poly([[-.24, .5], [-.1, .56], [0, .42], [.1, .56], [.24, .5]], 10, 1, false), ...[-1, 1].flatMap((s) => [...poly([[s * .5, .32], [s * 1.12, .2]], 6, 1, false), ...poly([[s * .5, .44], [s * 1.12, .5]], 6, 1, false)])],
  butterfly: () => [...line((u) => { const t = u * TAU, r = (Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) + Math.sin(t / 12) ** 5) / 3.1; return [Math.sin(t) * r * 1.05, -Math.cos(t) * r * .9 + .12]; }, 110), ...poly([[0, -.3], [0, .5]], 9, 1, false)],
  fish: () => [...line((u) => { const a = .42 + u * (TAU - .84); return [-.18 + .74 * Math.cos(a), .5 * Math.sin(a)]; }, 46), ...poly([[.5, -.2], [1, -.56], [.86, 0], [1, .56], [.5, .2]], 26, 1, false), ...circ(-.56, -.12, .07, 6, 1), ...line((u) => { const a = -1 + 2 * u; return [-.36 + .26 * Math.cos(a), .32 * Math.sin(a)]; }, 9, 1)],
  moon: () => [...line((u) => { const a = .62 + u * (TAU - 1.24); return [-.12 + Math.cos(a), Math.sin(a)]; }, 46), ...line((u) => { const a = .92 + u * (TAU - 1.84); return [.3 + .8 * Math.cos(a), .73 * Math.sin(a)]; }, 34), ...poly([[.62, -.36], [.7, -.14], [.92, -.06], [.7, .02], [.62, .24], [.54, .02], [.32, -.06], [.54, -.14]], 16, 1)],
  sun: () => [...circ(0, 0, .55, 34, '#ffd43b'), ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return line((u) => [Math.cos(a) * (.7 + u * .4), Math.sin(a) * (.7 + u * .4)], i % 2 ? 3 : 5, '#ff8c1a'); }).flat(), ...circ(-.2, -.1, .05, 4, 1), ...circ(.2, -.1, .05, 4, 1), ...line((u) => { const a = Math.PI * (.2 + .6 * u); return [.3 * Math.cos(a), .02 + .28 * Math.sin(a)]; }, 9, 1)],
  snow: () => Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU - Math.PI / 2, ro = (x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; return [...line((u) => ro(.08 + u * .95, 0), 11), ...[-1, 1].flatMap((s) => [...line((u) => ro(.45 + u * .24, s * (.05 + u * .22)), 4, 1), ...line((u) => ro(.72 + u * .16, s * (.05 + u * .15)), 3, 1)])]; }).flat(),
  blossom: () => [...line((u) => { const a = u * TAU, q = .62 + .38 * Math.abs(Math.cos(a * 2.5)); return [Math.sin(a) * q, -Math.cos(a) * q]; }, 80, '#ff8cc8'), ...circ(0, 0, .22, 14, '#ffd43b')],
  clover: () => [...[0, 1, 2, 3].flatMap((i) => { const a = i / 4 * TAU + Math.PI / 4; return line((u) => { const t = u * TAU, x = .42 * Math.sin(t) ** 3, y = -.42 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16.5 - .5; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a) - .12]; }, 24, '#38f06a'); }), ...line((u) => [.06 + u * .28, .02 + u * 1.02 - u * u * .1], 11, '#1fae4b')],
  diamond: () => [...poly([[-.5, -.68], [.5, -.68], [1, -.2], [0, .9], [-1, -.2]], 56, '#7fe9ff'), ...poly([[-1, -.2], [1, -.2]], 15, 1, false), ...poly([[-.5, -.68], [-.32, -.2], [0, .9], [.32, -.2], [.5, -.68]], 30, 1, false)],
  crown: () => [...poly([[-.9, .6], [-1, -.35], [-.48, .1], [0, -.7], [.48, .1], [1, -.35], [.9, .6]], 78, '#ffc24a'), ...poly([[-.88, .36], [.88, .36]], 14, '#ffc24a', false), ...[[-1, -.5, '#ff3b30'], [0, -.86, '#3d7bff'], [1, -.5, '#ff3b30']].flatMap(([a, b, q]) => circ(a, b, .08, 6, q))],
  note: () => [...circ(-.55, .62, .26, 16, 0, .2), ...circ(.5, .42, .26, 16, 0, .2), ...poly([[-.31, .58], [-.31, -.62], [.74, -.86], [.74, .38]], 46, 0, false), ...poly([[-.31, -.36], [.74, -.6]], 13, 1, false)],
  bolt: () => poly([[.18, -1], [-.62, .14], [-.08, .14], [-.3, 1], [.62, -.24], [.06, -.24], [.44, -1]], 76, '#ffe14d'),
  rocket: () => [...line((u) => { const a = Math.PI * (1 + u); return [.34 * Math.cos(a), -.3 + .72 * Math.sin(a)]; }, 24), ...poly([[-.34, -.3], [-.34, .45], [.34, .45], [.34, -.3]], 28, 0, false), ...poly([[-.34, .1], [-.7, .62], [-.34, .45]], 12, 1, false), ...poly([[.34, .1], [.7, .62], [.34, .45]], 12, 1, false), ...circ(0, -.28, .14, 11, '#7fe9ff'), ...poly([[-.22, .5], [-.14, .82], [0, .64], [.14, .86], [.22, .5]], 17, '#ff8c1a', false)],
  dog: () => [...line((u) => { const a = -.1 + u * (Math.PI + .2); return [.68 * Math.cos(a), .1 + .72 * Math.sin(a)]; }, 34), ...line((u) => [-.6 + 1.2 * u, -.42 - .12 * Math.sin(u * Math.PI)], 15), ...[-1, 1].flatMap((s) => [...line((u) => { const a = u * TAU; return [s * (.82 + .2 * Math.cos(a)), -.06 + .46 * Math.sin(a)]; }, 24, '#c98a4b'), ...circ(s * .27, -.06, .08, 7, 1, .12)]), ...circ(0, .26, .13, 9, '#ff4fb0', .09), ...line((u) => { const a = Math.PI * u; return [-.15 + .15 * Math.cos(a), .4 + .15 * Math.sin(a)]; }, 6, 1), ...line((u) => { const a = Math.PI * u; return [.15 + .15 * Math.cos(a), .4 + .15 * Math.sin(a)]; }, 6, 1)],
  bunny: () => [...circ(0, .38, .6, 42, 0, .56), ...[-1, 1].flatMap((s) => [...line((u) => { const a = u * TAU; return [s * .28 + .15 * Math.cos(a) + s * .06 * -Math.sin(a), -.6 + .46 * Math.sin(a)]; }, 24), ...line((u) => [s * (.3 + u * .02), -.82 + u * .42], 5, '#ff4fb0'), ...circ(s * .23, .24, .07, 6, 1, .1), ...poly([[s * .24, .5], [s * .72, .42]], 5, 1, false)]), ...circ(0, .46, .06, 5, '#ff4fb0'), ...poly([[-.12, .66], [0, .56], [.12, .66]], 6, 1, false)],
  pumpkin: () => [...circ(0, .12, .95, 58, '#ff8c1a', .74), ...poly([[-.06, -.62], [-.02, -.9], [.18, -.96]], 7, '#38f06a', false), ...[-1, 1].flatMap((s) => poly([[s * .58, -.02], [s * .36, -.34], [s * .16, -.02]], 13, '#ffe14d')), ...poly([[-.6, .26], [-.4, .4], [-.28, .28], [-.12, .48], [0, .34], [.12, .48], [.28, .28], [.4, .4], [.6, .26], [.36, .62], [-.36, .62]], 40, '#ffe14d')],
  ghost: () => [...line((u) => { const a = Math.PI * (1 + u); return [.66 * Math.cos(a), -.2 + .74 * Math.sin(a)]; }, 32, '#fff4e0'), ...poly([[-.66, -.2], [-.7, .86], [-.44, .62], [-.22, .88], [0, .62], [.22, .88], [.44, .62], [.7, .86], [.66, -.2]], 60, '#fff4e0', false), ...[-1, 1].flatMap((s) => circ(s * .24, -.28, .1, 9, '#a855ff', .15)), ...circ(0, .1, .1, 8, '#a855ff')],
  tree: () => [...poly([[0, -.86], [.34, -.4], [.18, -.4], [.52, .06], [.3, .06], [.72, .58], [-.72, .58], [-.3, .06], [-.52, .06], [-.18, -.4], [-.34, -.4]], 84, '#38f06a'), ...poly([[-.12, .58], [-.12, .84], [.12, .84], [.12, .58]], 9, '#c98a4b', false), ...circ(0, -.98, .07, 6, '#ffe14d'), ...[[0, -.35, '#ff3b30'], [-.2, .0, '#3d7bff'], [.2, .08, '#ffe14d'], [-.38, .4, '#ff4fb0'], [0, .36, '#2fe6e0'], [.4, .42, '#ff3b30']].flatMap(([a, b, q]) => circ(a, b, .045, 4, q))],
  usa: () => [...Array.from({ length: 7 }, (_, i) => line((u) => [(i < 4 ? -.02 : -1.15) + u * (i < 4 ? 1.22 : 2.35), -.7 + i * .22 + .07 * Math.sin(u * 5 + (i < 4 ? 2.4 : 0))], i < 4 ? 13 : 25, i % 2 ? '#fff4e0' : '#ff3b30')).flat(), ...Array.from({ length: 20 }, (_, i) => [-1.12 + (i % 5) * .24 + (Math.floor(i / 5) % 2) * .06, -.72 + Math.floor(i / 5) * .19, i % 2 ? '#fff4e0' : '#3d7bff'])],
  baseball: () => [...circ(0, 0, 1, 56, '#fff4e0'), ...[-1, 1].flatMap((s) => { const at = (a) => [s * (-1.3 + .8 * Math.cos(a)), .8 * Math.sin(a)]; return [...line((u) => at(-.95 + 1.9 * u), 16, '#ff3b30'), ...Array.from({ length: 7 }, (_, i) => { const a = -.8 + i * .27, [px, py] = at(a), nx = Math.cos(a) * s, ny = Math.sin(a); return [[px + nx * .1 - ny * .08 * s, py + ny * .1 + nx * .08 * s, '#ff3b30'], [px - nx * .1 - ny * .08 * s, py - ny * .1 + nx * .08 * s, '#ff3b30']]; }).flat()]; })],
  balloon: () => [...line((u) => { const a = u * TAU; return [.66 * Math.cos(a), -.28 + .78 * Math.sin(a) * (Math.sin(a) > 0 ? .92 : 1)]; }, 50), ...poly([[-.1, .62], [0, .5], [.1, .62]], 7, 0), ...line((u) => [.06 * Math.sin(u * 9), .62 + u * .42], 14, '#fff4e0'), ...circ(-.3, -.52, .08, 5, '#fff4e0', .14)],
  icecream: () => [...poly([[-.5, .02], [.5, .02], [0, 1.05]], 40, '#e0a35a'), ...poly([[-.3, .02], [.15, .65]], 6, '#c98a4b', false), ...poly([[.3, .02], [-.15, .65]], 6, '#c98a4b', false), ...line((u) => { const a = Math.PI * (1 + u); return [.62 * Math.cos(a), -.18 + .7 * Math.sin(a)]; }, 34), ...line((u) => [-.62 + 1.24 * u, -.08 + .09 * Math.sin(u * Math.PI * 6)], 20), ...circ(0, -.98, .12, 8, '#ff3b30')],
  boat: () => [...poly([[-1, .38], [1, .38], [.68, .74], [-.68, .74]], 42, '#c98a4b'), ...poly([[0, .38], [0, -1]], 12, '#fff4e0', false), ...poly([[.06, -.95], [.06, .26], [.8, .26]], 40, 0), ...poly([[-.06, -.72], [-.06, .26], [-.62, .26]], 30, 1), ...line((u) => [-1.15 + 2.3 * u, .92 + .06 * Math.sin(u * 22)], 20, '#2fe6e0')],
  house: () => [...poly([[-.68, -.06], [-.68, .86], [.68, .86], [.68, -.06]], 40, 0, false), ...poly([[-.92, -.02], [0, -.86], [.92, -.02]], 32, '#ff3b30', false), ...poly([[.4, -.52], [.4, -.86], [.58, -.86], [.58, -.36]], 10, '#ff3b30', false), ...poly([[-.16, .86], [-.16, .34], [.16, .34], [.16, .86]], 14, 1, false), ...poly([[-.52, .1], [-.28, .1], [-.28, .34], [-.52, .34]], 10, '#ffd43b'), ...poly([[.28, .1], [.52, .1], [.52, .34], [.28, .34]], 10, '#ffd43b')],
  cupcake: () => [...poly([[-.62, .12], [.62, .12], [.46, .92], [-.46, .92]], 40, '#ff4fb0'), ...[-.3, 0, .3].flatMap((v) => poly([[v, .2], [v * .8, .84]], 5, '#ffc1e6', false)), ...line((u) => { const a = Math.PI * (1 + u), q = 1 + .12 * Math.cos(u * Math.PI * 10); return [.72 * Math.cos(a) * q, .1 + .62 * Math.sin(a) * q]; }, 44, 0), ...circ(0, -.7, .13, 9, '#ff3b30'), ...poly([[0, -.82], [.12, -1.02]], 4, '#38f06a', false), ...[[-.3, -.2, '#38f06a'], [.25, -.3, '#3d7bff'], [0, -.05, '#ffd43b'], [.42, -.02, '#a855ff']].map(([a, b, q]) => [a, b, q])],
  trophy: () => [...poly([[-.62, -.86], [.62, -.86], [.5, -.3], [.18, .08], [-.18, .08], [-.5, -.3]], 50, '#ffc24a'), ...[-1, 1].flatMap((s) => line((u) => { const a = -Math.PI / 2 + u * Math.PI; return [s * (.6 + .26 * Math.cos(a)), -.58 + .24 * Math.sin(a)]; }, 10, '#ffc24a')), ...poly([[0, .08], [0, .5]], 5, '#ffc24a', false), ...poly([[-.42, .5], [.42, .5], [.42, .78], [-.42, .78]], 24, '#c98a4b'), ...poly([[0, -.72], [.07, -.56], [.24, -.54], [.11, -.43], [.15, -.26], [0, -.35], [-.15, -.26], [-.11, -.43], [-.24, -.54], [-.07, -.56]], 20, '#fff4e0')],
  bird: () => [...line((u) => { const a = u * TAU; return [-.05 + .62 * Math.cos(a), .12 + .42 * Math.sin(a)]; }, 40), ...circ(.6, -.32, .3, 20), ...poly([[.86, -.38], [1.12, -.28], [.86, -.2]], 8, '#ff8c1a', false), ...circ(.66, -.38, .05, 4, 1), ...poly([[-.62, .02], [-1.06, -.3], [-.96, .12], [-1.1, .32], [-.6, .26]], 18, 1, false), ...line((u) => { const a = Math.PI * (.95 + .9 * u); return [-.06 + .5 * Math.cos(a), .14 + .3 * Math.sin(a)]; }, 14, 1), ...poly([[-.1, .54], [-.14, .82]], 4, '#ff8c1a', false), ...poly([[.16, .54], [.14, .82]], 4, '#ff8c1a', false)],
  pizza: () => [...poly([[-.84, -.6], [.84, -.6], [0, 1]], 54, '#ffd43b'), ...line((u) => [-.92 + 1.84 * u, -.72 + .08 * Math.sin(u * Math.PI)], 22, '#c98a4b'), ...[[-.34, -.26], [.3, -.32], [0, .1], [-.04, -.42], [.16, .42]].flatMap(([a, b]) => circ(a, b, .11, 7, '#ff3b30'))],
  peace: () => [...circ(0, 0, 1, 60), ...poly([[0, -1], [0, 1]], 18, 1, false), ...poly([[0, .05], [-.7, .7]], 10, 1, false), ...poly([[0, .05], [.7, .7]], 10, 1, false)],
  flag: () => ['#ff3b30', '#ff8c1a', '#ffd43b', '#38f06a', '#3d7bff', '#a855ff'].flatMap((c, i) => line((u) => { const a = Math.PI * (1 + u * 1.02), r = 1 - i * .11; return [r * Math.cos(a), .45 + r * Math.sin(a)]; }, 34 - i * 3, c)),
};
