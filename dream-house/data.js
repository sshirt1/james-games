// 🏡 Dream House: what a house is made of (no 3D here, so it can be tested in Node: test/data.test.js).
// A house: { v: 1, name: [i, j], out: outside color, rooms: [room] }
// A room: { at: 0-8 (its square in the 3×3 plan), type, wall: [pattern, color], floor, things: [thing] }
// A thing: { k: which, x, z: meters from the room's middle, r: 0-7 eighths of a turn, c: color }
//   on a wall instead: { k, w: 0-3 (back, left, front, right), x: along it, y: height of its middle, c }
// Only numbers and names from these lists are ever kept, so a shared house can't carry any typed words.
export const SIZE = 6, HALF = 3, HIGH = 2.8, MAX_THINGS = 45, MAX_ROOMS = 9;

export const COLORS = [['Cream', '#efe3cf'], ['White', '#fafafa'], ['Gray', '#9aa3ad'], ['Black', '#33363d'], ['Navy', '#2b4a86'], ['Sky', '#79b8ea'], ['Teal', '#2f9c95'], ['Green', '#6fa85c'], ['Yellow', '#f3c13a'], ['Coral', '#ee7a5c'], ['Pink', '#f29bbd'], ['Purple', '#8d6cc9'], ['Wood', '#a8713f'], ['Red', '#cc3d3d']];
export const NAMES = [['Sunny', 'Cozy', 'Sparkly', 'Magic', 'Happy', 'Rainbow', 'Golden', 'Starry', 'Snuggly', 'Secret', 'Breezy', 'Royal'], ['Cottage', 'Castle', 'Hideout', 'Mansion', 'Nest', 'Palace', 'Treehouse', 'Villa', 'Lodge', 'Manor', 'Den', 'Lighthouse']];
export const OUTS = ['#f3efe6', '#e7c9b0', '#a9c7da', '#b9cfae', '#f0c3cf', '#cdbce3', '#b85c4a', '#5c6670'];
export const WALLS = ['plain', 'stripes', 'dots', 'stars', 'panels', 'bricks', 'tiles', 'leaves'];
export const FLOORS = [['oak', 'Oak wood'], ['dark', 'Dark wood'], ['white', 'White wood'], ['zigzag', 'Zigzag wood'], ['tile', 'White tile'], ['check', 'Checkers'], ['marble', 'Marble'], ['carpet', 'Soft carpet'], ['blue', 'Blue carpet'], ['pinkc', 'Pink carpet'], ['grass', 'Grass'], ['sand', 'Sand'], ['stone', 'Garden stones'], ['space', 'Moon rock']];

// k: [name, group, width, depth, height, starting color, extras]  extras: top = height things can stand on, on = can stand on things, wall, y = starting height on the wall, flat = a rug
export const THINGS = {
  sofa: ['Sofa', 'sit', 2.2, 0.95, 0.85, 6], loveseat: ['Small sofa', 'sit', 1.5, 0.9, 0.85, 9], armchair: ['Armchair', 'sit', 0.95, 0.9, 0.9, 8], beanbag: ['Beanbag', 'sit', 0.95, 0.95, 0.7, 11], chair: ['Chair', 'sit', 0.46, 0.5, 0.9, 12], stool: ['Tall stool', 'sit', 0.4, 0.4, 0.72, 12], deskchair: ['Desk chair', 'sit', 0.62, 0.62, 1.0, 5], throne: ['Throne', 'sit', 1.0, 0.85, 1.9, 11], bench: ['Bench', 'sit', 1.5, 0.45, 0.85, 12],
  bed: ['Bed', 'sleep', 1.15, 2.1, 1.05, 5], bigbed: ['Big bed', 'sleep', 1.9, 2.15, 1.15, 0], bunk: ['Bunk bed', 'sleep', 1.15, 2.15, 1.85, 4], canopy: ['Canopy bed', 'sleep', 1.75, 2.2, 2.2, 10], rocketbed: ['Rocket bed', 'sleep', 1.3, 2.5, 1.0, 13], crib: ['Crib', 'sleep', 0.75, 1.3, 1.0, 1],
  coffee: ['Low table', 'table', 1.1, 0.6, 0.42, 12, { top: 0.42 }], dining: ['Big table', 'table', 1.9, 0.95, 0.75, 12, { top: 0.75 }], round: ['Round table', 'table', 1.1, 1.1, 0.75, 1, { top: 0.75 }], desk: ['Desk', 'table', 1.3, 0.62, 0.75, 12, { top: 0.75 }], nightstand: ['Bedside table', 'table', 0.48, 0.42, 0.55, 12, { top: 0.55 }], dresser: ['Dresser', 'store', 1.2, 0.5, 0.85, 1, { top: 0.85 }],
  bookshelf: ['Bookshelf', 'store', 1.0, 0.35, 2.0, 12], lowshelf: ['Toy shelf', 'store', 1.3, 0.4, 0.8, 1, { top: 0.8 }], wardrobe: ['Wardrobe', 'store', 1.3, 0.6, 2.1, 1], chest: ['Treasure chest', 'store', 0.95, 0.6, 0.65, 12], tvstand: ['TV', 'store', 1.6, 0.42, 1.35, 12], fireplace: ['Fireplace', 'store', 1.5, 0.45, 1.25, 1, { top: 1.25 }],
  counter: ['Counter', 'cook', 1.0, 0.62, 0.92, 1, { top: 0.92 }], sinkc: ['Kitchen sink', 'cook', 1.0, 0.62, 1.25, 1], stove: ['Stove', 'cook', 0.75, 0.64, 1.05, 1], fridge: ['Fridge', 'cook', 0.85, 0.72, 1.85, 1], island: ['Kitchen island', 'cook', 1.9, 0.9, 0.92, 4, { top: 0.92 }],
  tub: ['Bathtub', 'wash', 1.7, 0.8, 0.62, 1], toilet: ['Toilet', 'wash', 0.42, 0.68, 0.8, 1], vanity: ['Bathroom sink', 'wash', 0.95, 0.52, 1.1, 5], shower: ['Shower', 'wash', 1.0, 1.0, 2.1, 1],
  tent: ['Tepee', 'play', 1.4, 1.4, 1.8, 0], slide: ['Slide', 'play', 0.75, 2.1, 1.5, 8], ballpit: ['Ball pit', 'play', 1.7, 1.7, 0.5, 5], horse: ['Rocking horse', 'play', 0.4, 0.95, 0.85, 12], easel: ['Easel', 'play', 0.7, 0.6, 1.25, 12], arcade: ['Arcade game', 'play', 0.7, 0.8, 1.75, 11], piano: ['Piano', 'play', 1.45, 0.6, 1.2, 3], trampoline: ['Trampoline', 'play', 1.8, 1.8, 0.5, 5], dino: ['Dinosaur', 'play', 0.8, 1.5, 1.4, 7], fishtank: ['Fish tank', 'play', 1.3, 0.5, 1.35, 3], telescope: ['Telescope', 'play', 0.7, 0.9, 1.4, 4], robot: ['Robot', 'play', 0.6, 0.45, 1.2, 5], teddy: ['Teddy bear', 'play', 0.42, 0.4, 0.55, 12, { on: 1 }],
  rug: ['Rug', 'cozy', 2.6, 1.8, 0.02, 9, { flat: 1 }], roundrug: ['Round rug', 'cozy', 2.2, 2.2, 0.02, 10, { flat: 1 }], lamp: ['Table lamp', 'cozy', 0.3, 0.3, 0.5, 0, { on: 1, light: 0.38 }], floorlamp: ['Tall lamp', 'cozy', 0.42, 0.42, 1.65, 0, { light: 1.45 }], plant: ['Big plant', 'cozy', 0.7, 0.7, 1.5, 1], smallplant: ['Little plant', 'cozy', 0.24, 0.24, 0.35, 9, { on: 1 }], flowers: ['Flowers', 'cozy', 0.24, 0.24, 0.45, 10, { on: 1 }], cake: ['Cake', 'cozy', 0.34, 0.34, 0.34, 10, { on: 1 }], fruit: ['Fruit bowl', 'cozy', 0.36, 0.36, 0.2, 1, { on: 1 }], laptop: ['Laptop', 'cozy', 0.36, 0.3, 0.24, 2, { on: 1 }], books: ['Books', 'cozy', 0.3, 0.24, 0.16, 4, { on: 1 }], candles: ['Candles', 'cozy', 0.26, 0.2, 0.26, 0, { on: 1, light: 0.24 }],
  dog: ['Dog', 'pets', 0.34, 0.8, 0.62, 12], cat: ['Cat', 'pets', 0.26, 0.56, 0.48, 9], bunny: ['Bunny', 'pets', 0.24, 0.36, 0.42, 1], doghouse: ['Dog house', 'pets', 0.95, 1.05, 1.1, 13], cattower: ['Cat tower', 'pets', 0.7, 0.6, 1.5, 0],
  tree: ['Tree', 'yard', 1.7, 1.7, 3.2, 7], pine: ['Pine tree', 'yard', 1.4, 1.4, 3.0, 7], bush: ['Bush', 'yard', 0.95, 0.95, 0.8, 7], flowerbed: ['Flower bed', 'yard', 1.6, 0.6, 0.5, 10], pool: ['Pool', 'yard', 3.4, 2.4, 0.3, 1], hottub: ['Hot tub', 'yard', 1.7, 1.7, 0.8, 12], swing: ['Swings', 'yard', 2.4, 1.3, 2.1, 13], sandbox: ['Sandbox', 'yard', 1.6, 1.6, 0.3, 12], fountain: ['Fountain', 'yard', 1.5, 1.5, 1.4, 1], picnic: ['Picnic table', 'yard', 1.7, 1.5, 0.75, 12, { top: 0.75 }], fence: ['Fence', 'yard', 1.5, 0.12, 0.85, 1], grill: ['Grill', 'yard', 1.1, 0.6, 1.1, 3], umbrella: ['Umbrella', 'yard', 2.0, 2.0, 2.3, 9],
  window: ['Window', 'wall', 1.4, 0.1, 1.3, 1, { wall: 1, y: 1.55 }], bigwindow: ['Window, curtains', 'wall', 2.0, 0.16, 1.9, 10, { wall: 1, y: 1.5 }], porthole: ['Round window', 'wall', 1.0, 0.1, 1.0, 1, { wall: 1, y: 1.6 }], door: ['Door', 'wall', 0.95, 0.1, 2.1, 1, { wall: 1, y: 1.05 }], art1: ['Sunset picture', 'wall', 1.0, 0.05, 0.75, 12, { wall: 1, y: 1.65 }], art2: ['Shapes picture', 'wall', 0.7, 0.05, 0.9, 3, { wall: 1, y: 1.65 }], art3: ['Rainbow picture', 'wall', 0.8, 0.05, 0.8, 1, { wall: 1, y: 1.65 }], mirror: ['Mirror', 'wall', 0.7, 0.05, 0.95, 12, { wall: 1, y: 1.55 }], clock: ['Clock', 'wall', 0.45, 0.06, 0.45, 3, { wall: 1, y: 2.0 }], shelf: ['Wall shelf', 'wall', 1.1, 0.25, 0.42, 12, { wall: 1, y: 1.7 }], cabinets: ['Wall cupboards', 'wall', 1.0, 0.36, 0.7, 1, { wall: 1, y: 1.95 }], walltv: ['Wall TV', 'wall', 1.5, 0.07, 0.88, 3, { wall: 1, y: 1.5 }], lights: ['String lights', 'wall', 2.6, 0.08, 0.4, 8, { wall: 1, y: 2.3, light: 0 }], neon: ['Glowing star', 'wall', 0.6, 0.06, 0.6, 10, { wall: 1, y: 1.9, light: 0 }],
};
export const GROUPS = [['sit', '🛋️', 'Sit'], ['sleep', '🛏️', 'Sleep'], ['table', '🍽️', 'Tables'], ['store', '📚', 'Store'], ['cook', '🍳', 'Kitchen'], ['wash', '🛁', 'Bath'], ['play', '🧸', 'Play'], ['cozy', '💡', 'Cozy'], ['pets', '🐶', 'Pets'], ['wall', '🖼️', 'Walls'], ['yard', '🌳', 'Yard']];
const ex = (k) => THINGS[k][6] || {};
export const isWall = (k) => !!ex(k).wall, isFlat = (k) => !!ex(k).flat, canStand = (k) => !!ex(k).on, topOf = (k) => ex(k).top || 0, lightOf = (k) => ex(k).light, wallY = (k) => ex(k).y;

// ---- themes ---- a wall, a floor, and which color big things (a), soft things (b) and extras (c) get
export const THEMES = {
  cozy: { name: 'Cozy', icon: '🍂', wall: ['panels', 0], floor: 0, a: 12, b: 9, c: 0 }, modern: { name: 'Modern', icon: '🏙️', wall: ['plain', 1], floor: 3, a: 1, b: 2, c: 3 }, candy: { name: 'Candy', icon: '🍭', wall: ['stripes', 10], floor: 2, a: 1, b: 10, c: 11 }, ocean: { name: 'Ocean', icon: '🌊', wall: ['tiles', 5], floor: 2, a: 1, b: 6, c: 8 },
  space: { name: 'Space', icon: '🚀', wall: ['stars', 4], floor: 13, a: 2, b: 11, c: 8 }, jungle: { name: 'Jungle', icon: '🌴', wall: ['leaves', 7], floor: 1, a: 12, b: 7, c: 8 }, royal: { name: 'Royal', icon: '👑', wall: ['dots', 11], floor: 6, a: 1, b: 11, c: 8 },
};
// ---- rooms ---- each starts with furniture already in it. [thing, x, z, turn, color a/b/c or a number] or on a wall [thing, 'w' + wall, along, color]
const L = {
  living: { name: 'Living room', icon: '🛋️', things: [['rug', 0, 0.2, 0, 'b'], ['sofa', 0, 1.5, 4, 'b'], ['armchair', -1.95, 0.4, 2, 'c'], ['coffee', 0, 0.35, 0, 'a'], ['tvstand', 0, -2.65, 0, 'a'], ['floorlamp', 1.7, 1.75, 0, 0], ['plant', -2.45, -2.4, 0, 1], ['bookshelf', 2.35, -2.75, 0, 'a'], ['fruit', 0.2, 0.35, 0, 1], ['bigwindow', 'w1', 0.2, 'b'], ['art1', 'w3', 0.3, 12]] },
  bedroom: { name: 'Bedroom', icon: '🛏️', things: [['roundrug', 0.1, 0.5, 0, 'c'], ['bigbed', 0, -1.85, 0, 'b'], ['nightstand', -1.35, -2.7, 0, 'a'], ['nightstand', 1.35, -2.7, 0, 'a'], ['lamp', -1.35, -2.7, 0, 0], ['flowers', 1.35, -2.7, 0, 10], ['dresser', 2.7, 0.5, 6, 'a'], ['wardrobe', -2.65, 1.6, 2, 'a'], ['beanbag', 1.6, 2.1, 5, 'c'], ['teddy', 0.35, 1.0, 1, 12], ['bigwindow', 'w1', 1.3, 'b'], ['lights', 'w0', 0, 8]] },
  kids: { name: 'Kids room', icon: '🧒', things: [['rug', 0.2, 0.6, 0, 'c'], ['bunk', -2.35, -1.8, 0, 'b'], ['desk', 0.6, -2.65, 0, 'a'], ['deskchair', 0.6, -2.05, 4, 'b'], ['lamp', 1.05, -2.7, 0, 0], ['lowshelf', 2.75, -0.6, 6, 'a'], ['tent', 1.8, 1.9, 5, 'b'], ['robot', -0.6, 1.2, 1, 5], ['teddy', 0.3, 0.9, 7, 12], ['window', 'w0', 0.6, 1], ['art3', 'w1', -1.3, 1], ['neon', 'w0', 2.2, 8]] },
  kitchen: { name: 'Kitchen', icon: '🍳', things: [['fridge', -2.5, -2.6, 0, 'a'], ['counter', -1.55, -2.65, 0, 'b'], ['stove', -0.67, -2.65, 0, 1], ['counter', 0.21, -2.65, 0, 'b'], ['sinkc', 1.21, -2.65, 0, 'b'], ['counter', 2.21, -2.65, 0, 'b'], ['island', 0, 0, 0, 'b'], ['stool', -0.6, 0.85, 4, 12], ['stool', 0, 0.85, 4, 12], ['stool', 0.6, 0.85, 4, 12], ['fruit', 0.4, 0, 0, 1], ['cake', -0.5, 0, 0, 10], ['plant', 2.4, 2.3, 0, 1], ['window', 'w0', 1.2, 1], ['cabinets', 'w0', -1.6, 'b'], ['cabinets', 'w0', 0, 'b']] },
  dining: { name: 'Dining room', icon: '🍽️', things: [['rug', 0, 0, 0, 'b'], ['dining', 0, 0, 0, 'a'], ['chair', -0.5, -0.75, 0, 'a'], ['chair', 0.5, -0.75, 0, 'a'], ['chair', -0.5, 0.75, 4, 'a'], ['chair', 0.5, 0.75, 4, 'a'], ['chair', -1.25, 0, 2, 'a'], ['chair', 1.25, 0, 6, 'a'], ['flowers', 0, 0, 0, 10], ['candles', 0.45, 0, 0, 0], ['fireplace', 0, -2.75, 0, 1], ['plant', 2.4, -2.4, 0, 1], ['plant', -2.4, -2.4, 0, 1], ['mirror', 'w0', 0, 12], ['bigwindow', 'w1', 0, 'b']] },
  bathroom: { name: 'Bathroom', icon: '🛁', floor: 4, things: [['roundrug', 0, 0.3, 0, 'b'], ['tub', -1.95, -2.5, 0, 1], ['vanity', 0.5, -2.7, 0, 'b'], ['toilet', 2.1, -2.6, 0, 1], ['shower', 2.4, 1.9, 6, 1], ['plant', -2.5, 1.9, 0, 1], ['lowshelf', -2.75, 0, 2, 'a'], ['mirror', 'w0', 0.5, 12], ['porthole', 'w0', -1.9, 1], ['candles', -2.75, 0, 0, 0]] },
  play: { name: 'Playroom', icon: '🎠', things: [['roundrug', 0, 0.4, 0, 'c'], ['ballpit', 1.8, -1.8, 0, 'b'], ['slide', -2.3, -1.2, 0, 8], ['tent', -1.8, 1.9, 3, 'b'], ['horse', 0.2, 0.6, 1, 12], ['arcade', 0, -2.55, 0, 'b'], ['easel', 2.4, 1.0, 6, 12], ['dino', 1.6, 2.2, 5, 7], ['lights', 'w0', 1.2, 8], ['art3', 'w1', 0.8, 1], ['window', 'w1', -1.2, 1]] },
  study: { name: 'Library', icon: '📚', things: [['rug', 0, 0.3, 0, 'b'], ['bookshelf', -2.4, -2.8, 0, 'a'], ['bookshelf', -1.4, -2.8, 0, 'a'], ['bookshelf', 1.4, -2.8, 0, 'a'], ['bookshelf', 2.4, -2.8, 0, 'a'], ['desk', 0, -0.6, 4, 'a'], ['deskchair', 0, -1.3, 0, 'b'], ['laptop', 0, -0.6, 0, 2], ['armchair', -1.9, 1.7, 3, 'b'], ['floorlamp', -2.6, 2.3, 0, 0], ['telescope', 2.2, 1.6, 5, 4], ['cat', 0.7, 1.2, 1, 9], ['window', 'w0', 0, 1], ['clock', 'w1', 0, 3]] },
  yard: { name: 'Garden', icon: '🌳', floor: 10, open: 1, things: [['tree', -2.0, -1.9, 0, 7], ['pool', 0.9, -1.4, 0, 1], ['umbrella', 1.9, 1.7, 0, 9], ['picnic', 1.9, 1.7, 0, 12], ['flowerbed', -2.1, -0.22, 2, 10], ['bush', -2.4, 2.4, 0, 7], ['bench', -0.7, 2.3, 4, 12], ['dog', -0.6, 0.9, 1, 12], ['doghouse', -1.6, 1.3, 2, 13]] },
  party: { name: 'Pet room', icon: '🐶', things: [['roundrug', 0, 0.3, 0, 'b'], ['doghouse', -2.2, -2.2, 1, 13], ['cattower', 2.3, -2.4, 0, 0], ['fishtank', 0.2, -2.7, 0, 3], ['loveseat', 0, 2.2, 4, 'b'], ['dog', -0.8, 0.2, 1, 12], ['cat', 0.9, 0.5, 6, 9], ['bunny', 0.1, 0.9, 0, 1], ['lowshelf', -2.75, 1.0, 2, 'a'], ['plant', 2.4, 2.3, 0, 1], ['window', 'w1', -0.6, 1], ['art1', 'w3', 0, 12]] },
};
export const ROOMS = L;
export function makeRoom(at, type, theme) {
  const R = L[type], T = THEMES[theme], pick = (c) => (typeof c === 'string' ? T[c] : c);
  const room = { at, type, wall: [T.wall[0], T.wall[1]], floor: R.floor ?? T.floor, things: [] };
  if (type === 'bathroom') room.wall = ['tiles', T.wall[1]];
  for (const t of R.things) room.things.push(typeof t[1] === 'string' ? { k: t[0], w: +t[1][1], x: t[2], y: wallY(t[0]), c: pick(t[3]) } : { k: t[0], x: t[1], z: t[2], r: t[3], c: pick(t[4]) });
  // one or two extras that go with the theme
  const extra = { space: { bedroom: ['telescope', 2.35, -1.3, 7, 4], kids: ['telescope', -2.3, 2.2, 3, 4], play: ['robot', -0.4, 2.2, 0, 2], living: ['robot', 2.3, 0, 6, 2] }, ocean: { living: ['fishtank', -2.7, -0.6, 2, 3], bedroom: ['chest', 0, 2.6, 4, 12], play: ['chest', 0.3, 2.6, 4, 12] }, royal: { living: ['throne', 1.95, 0.4, 6, 11], bedroom: ['throne', -1.0, 2.4, 4, 11] }, jungle: { living: ['plant', 2.4, 2.4, 0, 1], bedroom: ['plant', -2.4, -0.3, 0, 1], kids: ['dino', -2.2, 2.0, 1, 7], bathroom: ['plant', 0.9, 2.4, 0, 1] } }[theme]?.[type];
  if (extra) room.things.push({ k: extra[0], x: extra[1], z: extra[2], r: extra[3], c: extra[4] });
  return room;
}
export const emptyRoom = (at, type, theme) => ({ ...makeRoom(at, type, theme), things: [] });
export function newHouse(rnd = Math.random) { return { v: 1, name: [Math.floor(rnd() * NAMES[0].length), Math.floor(rnd() * NAMES[1].length)], out: 0, rooms: [] }; }
export const houseName = (h) => `${NAMES[0][h.name[0]]} ${NAMES[1][h.name[1]]}`;

// ---- where a thing can go ----
export function reach(k, r) { // half its width and depth once turned
  const [, , w, d] = THINGS[k], a = r * Math.PI / 4, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(w * c + d * s) / 2, (w * s + d * c) / 2];
}
const clamp = (v, lo, hi) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, v)));
export function settle(t) { // keep it inside the room
  if (isWall(t.k)) { const [, , w, , h] = THINGS[t.k]; t.x = clamp(t.x, -HALF + w / 2 + 0.05, HALF - w / 2 - 0.05); t.y = t.k === 'door' ? 1.05 : clamp(t.y, h / 2 + 0.1, HIGH - h / 2 - 0.05); } else { const [a, b] = reach(t.k, t.r); t.x = clamp(t.x, -HALF + a + 0.03, HALF - a - 0.03); t.z = clamp(t.z, -HALF + b + 0.03, HALF - b - 0.03); }
  return t;
}
// How high it stands: little things sit on the table under them
export function standing(room, t) {
  if (!canStand(t.k)) return 0; let y = 0;
  for (const o of room.things) { if (o === t || isWall(o.k) || !topOf(o.k)) continue; const a = -o.r * Math.PI / 4, dx = t.x - o.x, dz = t.z - o.z, lx = dx * Math.cos(a) + dz * Math.sin(a), lz = -dx * Math.sin(a) + dz * Math.cos(a), [, , w, d] = THINGS[o.k]; if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) y = Math.max(y, topOf(o.k)); }
  return y;
}
// A free spot for something new, nearest the middle of the room
export function freeSpot(room, k) {
  const r = 0, [a, b] = reach(k, r); if (isFlat(k)) return { x: 0, z: 0, r };
  if (canStand(k)) { const t = room.things.find((o) => topOf(o.k) && !room.things.some((p) => canStand(p.k) && Math.hypot(p.x - o.x, p.z - o.z) < 0.25)); if (t) return { x: t.x, z: t.z, r }; }
  let best = null;
  for (let x = -HALF + a + 0.05; x <= HALF - a; x += 0.25) for (let z = -HALF + b + 0.05; z <= HALF - b; z += 0.25) {
    if (room.things.some((o) => { if (isWall(o.k) || isFlat(o.k)) return false; const [c, d] = reach(o.k, o.r); return Math.abs(o.x - x) < a + c - 0.02 && Math.abs(o.z - z) < b + d - 0.02; })) continue;
    const s = Math.hypot(x, z - 0.6); if (!best || s < best.s) best = { x, z, r, s };
  }
  return best ? { x: best.x, z: best.z, r } : { x: 0, z: 0.5, r };
}
export function freeWall(room, k, walls = [0, 1, 3, 2]) {
  const [, , w, , h] = THINGS[k], y = wallY(k);
  for (const wall of walls) for (let i = 0; i < 24; i++) { const x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.25; if (Math.abs(x) > HALF - w / 2 - 0.05) continue; if (!room.things.some((o) => o.w === wall && Math.abs(o.x - x) < (THINGS[o.k][2] + w) / 2 && Math.abs(o.y - y) < (THINGS[o.k][4] + h) / 2)) return { w: wall, x, y }; }
  return { w: walls[0], x: 0, y };
}

// ---- reading a house that came from somewhere else: keep only what we know, inside its limits ----
export function clean(h) {
  const num = (v, d = 0) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : d), int = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0);
  if (!h || typeof h !== 'object' || !Array.isArray(h.rooms)) return null;
  const out = { v: 1, name: [int(h.name?.[0], NAMES[0].length), int(h.name?.[1], NAMES[1].length)], out: int(h.out, OUTS.length), rooms: [] }, seen = new Set();
  for (const r of h.rooms.slice(0, MAX_ROOMS)) {
    if (!r || !Object.hasOwn(L, r.type) || !Number.isInteger(r.at) || r.at < 0 || r.at > 8 || seen.has(r.at)) continue; seen.add(r.at);
    const room = { at: r.at, type: r.type, wall: [WALLS.includes(r.wall?.[0]) ? r.wall[0] : 'plain', int(r.wall?.[1], COLORS.length)], floor: int(r.floor, FLOORS.length), things: [] };
    for (const t of (Array.isArray(r.things) ? r.things : []).slice(0, MAX_THINGS)) { if (!t || !Object.hasOwn(THINGS, t.k)) continue; const c = int(t.c, COLORS.length); room.things.push(settle(isWall(t.k) ? { k: t.k, w: int(t.w, 4), x: num(t.x), y: num(t.y, 1.5), c } : { k: t.k, x: num(t.x), z: num(t.z), r: int(t.r, 8), c })); }
    out.rooms.push(room);
  }
  return out;
}
