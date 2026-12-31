// ☄️ Comet Keys: levels, words and saves, with no page code (test/engine.test.mjs).
// 6 worlds of 5 levels. Each world adds keys; each level plays differently. Progress: { lv: { <level>: { s: stars, b: best score } },
// best: Star Shower record, miss: { <key>: how often it's missed }, pace: how fast words come, t: when pace last changed, ship, who: index in WHO, tests: typing tests }.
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
// ── ⏱️ the one-minute typing test ──
const LINES = ['the baker opened her window and let the smell of warm bread drift down the street.', 'on monday the library got a new clock that runs a little fast.', 'my neighbor grows tomatoes in old boots along the fence.', 'if you listen closely, the river sounds like people telling secrets.', 'we packed sandwiches, a map, and far too many umbrellas.', 'the train was late, so everyone on the platform started to sing.', 'a good idea often shows up when you are washing the dishes.', 'she painted the door blue because it made the rain look cheerful.', 'the smallest dog in the park was clearly in charge.', 'after the storm, the garden smelled like mint and wet stone.', 'he kept a jar of buttons, one for every town he had visited.', 'the moon followed us home and waited above the roof.', 'learning something new feels slow at first, then quick all at once.', 'they built a bridge of blocks that reached across the kitchen.', 'grandpa says the best soup takes all afternoon and one long story.', 'the kite pulled so hard that both of us had to hold on.'];
export function testText(r = Math.random) { const a = () => LINES.map((x) => [r(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]); return [...a(), ...a()].join(' '); }
export const wpm = (keys, secs) => (secs > 0 ? Math.round(keys / 5 / (secs / 60)) : 0);   // a "word" is 5 keys, spaces included
// Who to compare with. Grown-ups: the average (52) is from 168,000 people in a study by Aalto University and the University of Cambridge
// (2018), many of whom had taken a typing class; the spread of about 20 makes percentiles an estimate. Grades: Typing.com's guideline
// ranges. Nobody publishes good percentiles for children, so grades never show one.
export const WHO = [['Kindergarten', 2, 5], ['1st grade', 5, 7], ['2nd grade', 7, 10], ['3rd to 5th grade', 8, 20], ['6th to 8th grade', 20, 30], ['High school', 30, 40], ['Grown-up', 52, 20]];
export const ADULT = 6;
export function percentile(x, mean = WHO[ADULT][1], sd = WHO[ADULT][2]) { const z = (x - mean) / sd, k = 1 / (1 + .2316419 * Math.abs(z)), q = .3989423 * Math.exp(-z * z / 2) * k * (.3193815 + k * (-.3565638 + k * (1.781478 + k * (-1.821256 + k * 1.330274)))); return Math.min(99, Math.max(1, Math.round((z > 0 ? 1 - q : q) * 100))); }
export function compare(who, x) {
  if (who === ADULT) { const p = percentile(x); return { p, text: `Faster than about ${p}% of grown-ups who took an online typing test` }; }
  const [n, a, b] = WHO[who], up = WHO.findIndex(([, lo], i) => i > who && i < ADULT && x < lo);
  if (x < a) return { text: `The usual range for ${n} is ${a} to ${b}. You’re on your way: ${a - x} more to reach it!` };
  if (x <= b) return { text: `Right in the usual range for ${n} (${a} to ${b})` };
  const reach = [...WHO.keys()].filter((i) => i > who && i < ADULT && x >= WHO[i][1]).at(-1); return { text: `Above the usual range for ${n} (${a} to ${b})${reach ? `. That’s ${WHO[reach][0]} speed!` : '!'}` };
}
export const starsFor = (acc, hearts, max) => (acc >= .93 && hearts >= max - 1 ? 3 : acc >= .82 && hearts >= max - 3 ? 2 : 1);
export const times = (streak) => (streak >= 50 ? 4 : streak >= 25 ? 3 : streak >= 10 ? 2 : 1);
export const newPace = (p, won, hearts) => Math.round(Math.min(2.2, Math.max(.5, p * (!won ? .82 : hearts >= 5 ? 1.08 : hearts >= 3 ? 1 : .94))) * 100) / 100;
export const total = (d) => Object.values(d.lv).reduce((t, x) => t + x.s, 0);
export const open = (d, id) => id === 0 || !!d.lv[id] || !!d.lv[id - 1];   // one flight at a time, so friends can compare how far they are
export const empty = () => ({ lv: {}, best: 0, miss: {}, pace: 1, t: 0, ship: 0, who: null, tests: [] });
export function merge(a, b) {
  const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0));
  for (const x of [a, b]) { if (!x) continue;
    for (const [k, v] of Object.entries(x.lv || {})) if (/^\d+$/.test(k) && +k < 30 && v) o.lv[k] = { s: Math.max(o.lv[k]?.s || 1, n(v.s, 3)), b: Math.max(o.lv[k]?.b || 0, n(v.b, 1e6)) };
    for (const [k, v] of Object.entries(x.miss || {})) if (/^[a-z,.]$/.test(k)) o.miss[k] = Math.max(o.miss[k] || 0, n(v, 99));
    o.best = Math.max(o.best, n(x.best, 1e6)); if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.pace = Math.min(2.2, Math.max(.5, +x.pace || 1)); o.ship = n(x.ship, SHIPS.length - 1); o.who = x.who == null ? null : n(x.who, ADULT); }
    for (const y of Array.isArray(x.tests) ? x.tests : []) if (Array.isArray(y) && +y[0] > 0 && !o.tests.some((z) => z[0] === +y[0])) o.tests.push([+y[0], n(y[1], 400), n(y[2], 100)]); }
  o.tests = o.tests.sort((p, q) => p[0] - q[0]).slice(-100);   // [when, words a minute, % right]
  return o;
}
// ── 📬 challenges (game.js, pinochle/js/duel.js): both type the same passage, the clock runs from Start (and keeps going if you
// leave), and each mistake still red at the end adds PENALTY ms, so the quicker, more careful typist wins the round ──
export const PENALTY = 2000;
export const LENGTHS = { short: '🐣 Short', long: '🚀 Long' };
export function racePassage(len, r = Math.random) {
  const pool = len === 'long' ? LINES : STORIES, a = Math.floor(r() * pool.length); let b = Math.floor(r() * (pool.length - 1)); if (b >= a) b++;
  return `${pool[a]} ${pool[b]}`;
}
// typed: the keys in each place (a wrong one stays until ⌫ fixes it). Gives { wrong, ms } for a finished passage.
export function raceTime(text, typed, ms) { let wrong = 0; for (let i = 0; i < text.length; i++) if (typed[i] !== text[i]) wrong++; return { wrong, ms: Math.max(1, Math.round(ms)) + wrong * PENALTY }; }
