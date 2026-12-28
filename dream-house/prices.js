// 🧱 What everything in My House costs, in Bricks. The database has its own copy (supabase/my_house_prices.sql) and is the
// one that charges, so after any change here run: node dream-house/test/make-prices.mjs, and run that SQL.
// Never raise a price lightly: people save up for things. Things are paid for one by one; paint, wallpaper and floors
// are bought once and can then be used anywhere. A new thing in data.js needs a price here (test/prices.test.mjs checks).
import { THINGS2 } from './things2.js';
import { THINGS, COLORS, WALLS, FLOORS, ROOMS, finish } from './data.js';
const T = {
  15: 'books fruit milkshake pizza toaster blender duckpile smallplant flowers candles stool',
  25: 'chair lamp cake teddy laptop donuts candyjars art1 art2 art3 clock mirror shelf roundrug rug snowglobe mixer spellbook potion cupcakes window porthole dartboard poof fence',
  45: 'nightstand floorlamp plant bush coffee lowshelf beanbag bench deskchair towels sidetable round cabinets lights bunny hamster easel door jewelbox lavalamp blocks crownstand bunting campchair flowerbed toilet vanity counter soccer turtle penguin',
  80: 'armchair loveseat bed crib desk dresser bookshelf wardrobe chest stove sinkc cat fox dog doghouse cattower balloons presents mushroom donutchair horse globe bigwindow heartmirror sunmirror neon neonheart neonbolt walltv wallhoop tub shower shoeshelf hearttable picnic umbrella snowman firepit pine palm tree sandbox grill parrot guitar speaker lollipops stars3d tvstand trophy icecreamlamp dollhouse playkitchen pinata',
  140: 'sofa bigbed bunk dining fridge island fireplace tent slide ballpit fishtank telescope robot trampoline piano gamingchair glasstable gumball flamingo panda robotdog arcade recliner eggchair hammock neonrainbow neoncrown wings magicmirror dressrack vanitytable gamedesk safe candytree cherrytree lemonade popcorn cottoncandy bigteddy trophycase basketball unicornhead racecar bigcake ropelights',
  250: 'throne canopy rocketbed dino curvysofa heartchair shellchair crystals goldpile wishingwell teepeebed carbed pizzaoven pony train drums jukebox photobooth airhockey pingpong pinball clawmachine discoball chocofountain sodabar icecreamcart swing climbdome climbwall stainedglass movieposter pond hottub bigmushroom goldtub',
  450: 'chandelier djbooth stage pooltable racinggame dancefloor hearttub cloudbed shellbed fairydoor rainbowarch loftslide fountain gazebo grandpiano pool balloonride',
  800: 'unicorn carousel pirateship castlebed spaceship treehouse bouncycastle waterslide castletower rocket',
  1500: 'dragon ferriswheel',
};
const P = {}; for (const [n, l] of Object.entries(T)) for (const k of l.split(' ')) P[k] = +n;
for (const [k, t] of Object.entries(THINGS2)) P[k] = t[6];   // these have their price in things2.js
export const DEFAULT = 80;
export const priceOfThing = (k) => P[k] ?? DEFAULT;
export const unlisted = () => Object.keys(THINGS).filter((k) => !P[k]), unknown = () => Object.keys(P).filter((k) => !THINGS[k]);
const PAINT = { metal: 60, glitter: 90, neon: 90, rainbowglitter: 200, rainbow: 150, pearl: 120, mermaid: 150, galaxy: 200 };
export const priceOfColor = (c) => (finish(c) ? PAINT[finish(c)] ?? 100 : 0);          // plain colors are free
export const priceOfWall = (w) => (WALLS.indexOf(w) < 8 ? 0 : ['galaxy', 'rainbow'].includes(w) ? 150 : 80);
export const priceOfFloor = (i) => (i < 14 ? 0 : ['lava', 'galaxy', 'disco', 'goldtile'].includes(FLOORS[i][0]) ? 180 : 100);
export const ROOM_PRICES = [0, 250, 400, 600, 850, 1150, 1500, 1900, 2400, ...Array(8).fill(2400)];   // the first room is free, then each one costs more
export const UPSTAIRS = 5000;          // 🪜 the second floor, with one more room to put on it: for sale once all 9 rooms downstairs are bought
export const canGoUp = (own) => !own.up && own.rooms >= 9;
export const mostRooms = (own) => (own.up ? 18 : 9), roomPrice = (own) => ROOM_PRICES[own.rooms - (own.up ? 1 : 0)];   // the room that came with upstairs doesn't make the next one cost more
// every item code the shop sells: a thing's key, 'color:<number>', 'wall:<name>' or 'floor:<number>'
export const ITEMS = [...Object.keys(THINGS).map((k) => [k, priceOfThing(k), THINGS[k][5]]), ...COLORS.map((_, i) => [`color:${i}`, priceOfColor(i), null]), ...WALLS.map((w) => [`wall:${w}`, priceOfWall(w), null]), ...FLOORS.map((_, i) => [`floor:${i}`, priceOfFloor(i), null])];
export const PRICE = Object.fromEntries(ITEMS.map(([k, n]) => [k, n]));

// ---- what a player has ---- own: { things: { sofa: 2 }, paints: ['color:31', 'wall:galaxy'], rooms: 1, up: has upstairs, started }
export const noStuff = () => ({ things: {}, paints: [], rooms: 1, up: false, started: false });
export const inHouse = (h) => { const n = {}; for (const r of h?.rooms || []) for (const t of r.things) n[t.k] = (n[t.k] || 0) + 1; return n; };
export const stored = (own, h) => { const used = inHouse(h), o = {}; for (const [k, n] of Object.entries(own.things)) if (n > (used[k] || 0)) o[k] = n - (used[k] || 0); return o; };   // 📦 owned but not in a room
export const hasPaint = (own, item) => !PRICE[item] || own.paints.includes(item);
export const colorOk = (own, k, c) => hasPaint(own, `color:${c}`) || THINGS[k]?.[5] === c;   // a thing can always have the color it came in
// What this room would use that isn't owned yet: { items: { code: how many }, cost }. h: the house without that room
export function missing(room, own, h) {
  const left = stored(own, h), need = {}, paint = (i) => { if (!hasPaint(own, i)) need[i] = 1; };
  paint(`wall:${room.wall[0]}`); paint(`color:${room.wall[1]}`); paint(`floor:${room.floor}`);
  for (const t of room.things) { if (left[t.k]) left[t.k]--; else need[t.k] = (need[t.k] || 0) + 1; if (!colorOk(own, t.k, t.c)) need[`color:${t.c}`] = 1; }
  return { items: need, cost: costOf(need) };
}
export const costOf = (items) => Object.entries(items).reduce((a, [k, n]) => a + (k === 'upstairs' ? UPSTAIRS : PRICE[k]) * n, 0);
// Adds what was bought (the database does the same in my_house_buy())
export function gain(own, items) { const o = { ...own, things: { ...own.things }, paints: [...own.paints] }; for (const [k, n] of Object.entries(items)) { if (k === 'room') o.rooms += n; else if (k === 'upstairs') { o.up = true; o.rooms++; } else if (k.includes(':')) { if (!o.paints.includes(k)) o.paints.push(k); } else o.things[k] = (o.things[k] || 0) + n; } return o; }

// ---- 🎁 the first room ---- free, with a few plain things to begin with
export const STARTERS = {
  bedroom: [['roundrug', 0.1, 0.5, 0, 10], ['bed', 0, -1.85, 0, 5], ['nightstand', -1.0, -2.7, 0, 12], ['lamp', -1.0, -2.7, 0, 0], ['window', 'w1', 0.4, 1]],
  living: [['rug', 0, 0.2, 0, 9], ['loveseat', 0, 1.5, 4, 6], ['coffee', 0, 0.35, 0, 12], ['plant', -2.45, -2.4, 0, 1], ['window', 'w0', 0, 1]],
  kids: [['rug', 0.2, 0.6, 0, 5], ['bed', -2.2, -1.7, 0, 8], ['lowshelf', 1.2, -2.7, 0, 1], ['teddy', 0.3, 0.9, 7, 12], ['window', 'w1', 1.2, 1]],
  kitchen: [['round', 0.2, 0.7, 0, 1], ['chair', 0.2, 1.6, 4, 12], ['stove', 0.4, -2.65, 0, 1], ['sinkc', -0.6, -2.65, 0, 6], ['window', 'w1', 0.4, 1]],
};
export function starterRoom(at, type, wallY) { return { at, type, wall: [{ bedroom: 'plain', living: 'panels', kids: 'stars', kitchen: 'tiles' }[type], { bedroom: 5, living: 0, kids: 11, kitchen: 1 }[type]], floor: ROOMS[type].floor ?? { bedroom: 7, living: 0, kids: 2, kitchen: 4 }[type], things: STARTERS[type].map((t) => (typeof t[1] === 'string' ? { k: t[0], w: +t[1][1], x: t[2], y: wallY(t[0]), c: t[3] } : { k: t[0], x: t[1], z: t[2], r: t[3], c: t[4] })) }; }
