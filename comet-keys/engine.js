// ☄️ Comet Keys: levels, words and saves, with no page code (test/engine.test.mjs).
// 6 worlds of 5 levels. Each world adds keys; each level plays differently. Progress: { lv: { <level>: { s: stars, b: best score } },
// best: Star Shower record, miss: { <key>: how often it's missed }, pace: how fast words come, t: when pace last changed, ship }.
export const WORLDS = [
  { name: 'Home Row Harbor', e: '🏝️', add: 'asdfghjkl', pal: ['🐙', 'Inky'] },
  { name: 'Tangerine Moon', e: '🌕', add: 'eiru', pal: ['🦊', 'Marmalade'] },
  { name: 'Whispering Rings', e: '🪐', add: 'towpyq', pal: ['🦉', 'Professor Hoot'] },
  { name: 'Volcano Star', e: '🌋', add: 'nmcvbxz', pal: ['🐲', 'Ember'] },
  { name: 'Long Word Nebula', e: '🌌', add: '', pal: ['🐳', 'Bubbles'] },
  { name: 'Story Galaxy', e: '✨', add: ',.', pal: ['🦄', 'Twinkle'] },
];
export const KINDS = [['letters', '🔤', 'Falling keys'], ['words', '☄️', 'Comet words'], ['race', '🏁', 'Space race'], ['words2', '🌠', 'Fast comets'], ['boss', '⛈️', 'Storm cloud']];
export const SHIPS = [['☄️', 0], ['🚀', 6], ['🛸', 14], ['🐝', 24], ['🦋', 36], ['🐉', 50], ['🌈', 68], ['👑', 90]];
export const keysOf = (w) => WORLDS.slice(0, w + 1).map((x) => x.add).join('');
const BANK = `sad dad ask fall flash glad hall half salad dash flag gas all glass lads fads gash jag slag gall sash shall flask
 fire seed read ride side three? real rush dish fish shark light field juggle square? dressed tiger? sugar lake ice? leaf idea jelly fresh fudge girl hug hill drill shield radar red like life hide safe suds guide fries deer rail raid freed glide fiddle giggle riddle ladder saddle luggage
 star top sport water tower happy pretty puppy party goat tooth forest silly story quiet proud power world tiger today flower giraffe turtle parrot potato spider toy yes post paper pilot people purple pirate quilt frog dog hello yellow popped tulip photo
 moon comet cabin banana magic music monkey zebra box fox maze pizza buzz cave movie river number button kitten rabbit summer winter candy cookie muffin zoom next dragon rocket planet penguin mango bubble carrot camel cactus velvet wizard pumpkin lemon melon ocean animal jungle camping vanilla
 adventure butterfly astronaut dinosaur chocolate crocodile sandwich treasure mountain elephant telescope strawberry spaceship midnight hurricane important wonderful jellyfish waterfall snowflake volcano umbrella hamburger grandmother skateboard trampoline marshmallow helicopter blueberry playground basketball`.split(/\s+/).filter((w) => w && !w.includes('?'));
const STORIES = ['the fox flew past the moon, waving.', 'a tiny robot lost its left sock.', 'we baked a cake as big as a bus.', 'my cat drives a very small train.', 'the stars hummed, and we sang along.', 'an owl fixed the ship with jam.', 'look, the comet is wearing a hat.', 'seven frogs jumped over the lamp.', 'please do not feed the volcano.', 'the whale told a joke, then giggled.', 'quick, zip up your space boots.', 'our map was drawn by a sleepy bee.'];
export function wordsFor(w, min = 2, max = 99) { const ok = new Set(keysOf(w)); return BANK.filter((x) => x.length >= min && x.length <= max && [...x].every((c) => ok.has(c))); }
// words with new keys, and with keys this player misses, come up more
function choose(list, n, w, miss, r) {
  const fresh = new Set(WORLDS[w].add), out = [], bag = list.map((x) => [x, 1 + [...x].reduce((t, c) => t + (fresh.has(c) ? .6 : 0) + Math.min(1.5, (miss[c] || 0) * .15), 0)]);
  while (out.length < n && bag.length) { let t = r() * bag.reduce((a, b) => a + b[1], 0), i = 0; while (i < bag.length - 1 && (t -= bag[i][1]) > 0) i++; out.push(bag.splice(i, 1)[0][0]); }
  for (let i = 0; out.length < n; i++) out.push(out[i]);
  return out;
}
export function makeLevel(id, miss = {}, r = Math.random) {
  const w = Math.floor(id / 5), kind = KINDS[id % 5][0], keys = [...keysOf(w)].filter((c) => /[a-z]/.test(c)), fresh = [...(WORLDS[w].add.replace(/[,.]/g, '') || keysOf(w).replace(/[,.]/g, ''))];
  const long = w === 4 ? wordsFor(w, 8) : w === 5 ? wordsFor(w, 6) : null;
  let items;
  if (kind === 'letters') items = Array.from({ length: 22 }, (_, i) => { const a = fresh[Math.floor(r() * fresh.length)], b = keys[Math.floor(r() * keys.length)]; return i < 12 ? a : w >= 4 ? choose(wordsFor(w, 4, 6), 1, w, miss, r)[0] : a + b; });
  else if (kind === 'race') items = w === 5 ? choose(STORIES, 2, w, miss, r).join(' ').split(' ') : choose(long || wordsFor(w, 3, 7), w === 4 ? 6 : 9, w, miss, r);
  else if (kind === 'boss') items = choose(long || wordsFor(w, w ? 4 : 3), 10, w, miss, r).sort((a, b) => a.length - b.length);
  else items = choose(long || wordsFor(w, kind === 'words' ? 2 : 4, kind === 'words' ? 5 : 9), kind === 'words' ? 12 : 15, w, miss, r);
  return { id, w, kind, items, hearts: 5, cps: (.85 + w * .2) * (kind === 'words2' ? 1.2 : 1) };   // cps = keys a second it expects
}
export const starsFor = (acc, hearts, max) => (acc >= .93 && hearts >= max - 1 ? 3 : acc >= .82 && hearts >= max - 3 ? 2 : 1);
export const times = (streak) => (streak >= 50 ? 4 : streak >= 25 ? 3 : streak >= 10 ? 2 : 1);
export const newPace = (p, won, hearts) => Math.round(Math.min(2.2, Math.max(.5, p * (!won ? .82 : hearts >= 5 ? 1.08 : hearts >= 3 ? 1 : .94))) * 100) / 100;
export const total = (d) => Object.values(d.lv).reduce((t, x) => t + x.s, 0);
export const open = (d, id) => id % 5 === 0 || !!d.lv[id - 1];
export const empty = () => ({ lv: {}, best: 0, miss: {}, pace: 1, t: 0, ship: 0 });
export function merge(a, b) {
  const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0));
  for (const x of [a, b]) { if (!x) continue;
    for (const [k, v] of Object.entries(x.lv || {})) if (/^\d+$/.test(k) && +k < 30 && v) o.lv[k] = { s: Math.max(o.lv[k]?.s || 1, n(v.s, 3)), b: Math.max(o.lv[k]?.b || 0, n(v.b, 1e6)) };
    for (const [k, v] of Object.entries(x.miss || {})) if (/^[a-z,.]$/.test(k)) o.miss[k] = Math.max(o.miss[k] || 0, n(v, 99));
    o.best = Math.max(o.best, n(x.best, 1e6)); if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.pace = Math.min(2.2, Math.max(.5, +x.pace || 1)); o.ship = n(x.ship, SHIPS.length - 1); } }
  return o;
}
