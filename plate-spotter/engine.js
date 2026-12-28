// 🚗 Plate Spotter: the states, points, badges and saves, with no page code (test/engine.test.mjs). The map is in map.js.
import { PLACE, NEXT } from './map.js';
// [letters, name, capital, nickname, something fun, picture, plate colors (sky, ground, writing)]. Facts that stay true: no "newest" or counts that change.
export const STATES = `
AL|Alabama|Montgomery|Yellowhammer State|The giant rockets that took people to the Moon were designed in Huntsville, Alabama.|🚀|#fff3bf,#e8590c,#a61e4d
AK|Alaska|Juneau|The Last Frontier|It’s the biggest state: more than twice the size of Texas!|🐻|#ffe066,#1c7ed6,#1b3a6b
AZ|Arizona|Phoenix|Grand Canyon State|The Grand Canyon is about a mile deep.|🌵|#ffd8a8,#7048e8,#5f3dc4
AR|Arkansas|Little Rock|The Natural State|There’s a park where you can dig for real diamonds and keep what you find.|💎|#e7f5ff,#2b8a3e,#c92a2a
CA|California|Sacramento|Golden State|The tallest tree in the world grows here. It’s taller than the Statue of Liberty!|🌲|#fff9db,#f59f00,#1864ab
CO|Colorado|Denver|Centennial State|More than 50 of its mountains are over 14,000 feet tall.|🏔️|#ffffff,#2b8a3e,#1b4332
CT|Connecticut|Hartford|Constitution State|The first phone book was printed here in 1878. It was one page long!|☎️|#a5d8ff,#ffffff,#1b3a6b
DE|Delaware|Dover|The First State|It was the very first state to say yes to the Constitution.|1️⃣|#1864ab,#ffd43b,#ffec99
DC|Washington, D.C.|It is the capital!|The Nation’s Capital|It isn’t a state: it’s the capital of the whole country. The White House has 132 rooms.|🏛️|#ffffff,#e03131,#1c3f94
FL|Florida|Tallahassee|Sunshine State|It’s the only place where alligators and crocodiles both live in the wild.|🐊|#fff4e6,#40c057,#2b8a3e
GA|Georgia|Atlanta|Peach State|It’s famous for peaches, but it grows more peanuts than any other state.|🍑|#ffe8cc,#ff922b,#2f5233
HI|Hawaii|Honolulu|Aloha State|It’s the only state made entirely of islands.|🌺|#ffffff,#f783ac,#5f3dc4
ID|Idaho|Boise|Gem State|It grows more potatoes than any other state.|🥔|#ffe3e3,#2f9e44,#1b3a6b
IL|Illinois|Springfield|Prairie State|The building often called the world’s first skyscraper went up in Chicago in 1885. It had 10 floors.|🏙️|#d0ebff,#74c0fc,#c92a2a
IN|Indiana|Indianapolis|Hoosier State|In the Indy 500, race cars go around the track 200 times.|🏎️|#e7f5ff,#1971c2,#1b3a6b
IA|Iowa|Des Moines|Hawkeye State|It has many more pigs than people.|🐖|#dbe4ff,#82c91e,#212529
KS|Kansas|Topeka|Sunflower State|The middle of the 48 states that touch is near a small town here called Lebanon.|🌻|#d0ebff,#fab005,#1b3a6b
KY|Kentucky|Frankfort|Bluegrass State|Mammoth Cave is the longest cave we know of in the world.|🐎|#e7f5ff,#4c6ef5,#1b3a6b
LA|Louisiana|Baton Rouge|Pelican State|One of its bridges goes over a lake for almost 24 miles.|🎷|#fff9db,#7048e8,#a61e1e
ME|Maine|Augusta|Pine Tree State|Most of America’s lobsters are caught here.|🦞|#fff4e6,#2b8a3e,#1b4332
MD|Maryland|Annapolis|Old Line State|Its official state sport is jousting, like knights on horses.|🦀|#fff3bf,#e03131,#212529
MA|Massachusetts|Boston|Bay State|Basketball was invented here in 1891, with a peach basket for a hoop.|🏀|#ffffff,#a5d8ff,#c92a2a
MI|Michigan|Lansing|Great Lakes State|It touches four of the five Great Lakes, and part of it is shaped like a mitten.|🧤|#ffffff,#1864ab,#1b3a6b
MN|Minnesota|Saint Paul|North Star State|People call it the Land of 10,000 Lakes, but it really has more than 11,000!|🛶|#e7f5ff,#1c7ed6,#1b3a6b
MS|Mississippi|Jackson|Magnolia State|The teddy bear got its name from a hunting trip President Teddy Roosevelt took here.|🧸|#fff4e6,#b2f2bb,#1864ab
MO|Missouri|Jefferson City|Show Me State|The Gateway Arch in St. Louis is exactly as wide as it is tall: 630 feet.|🌉|#d0ebff,#4dabf7,#1b3a6b
MT|Montana|Helena|Treasure State|It has more cows than people.|🐄|#4dabf7,#1864ab,#ffffff
NE|Nebraska|Lincoln|Cornhusker State|Every spring, hundreds of thousands of cranes stop here to rest on their long trip.|🌽|#fff9db,#fcc419,#1b3a6b
NV|Nevada|Carson City|Silver State|It gets less rain than any other state.|🎰|#ffe8cc,#748ffc,#1b3a6b
NH|New Hampshire|Concord|Granite State|The wind on top of Mount Washington once blew 231 miles an hour!|🌬️|#d3f9d8,#8ce99a,#2b8a3e
NJ|New Jersey|Trenton|Garden State|It’s the most crowded state: more people for each square mile than any other.|🍅|#fff3bf,#ffe066,#212529
NM|New Mexico|Santa Fe|Land of Enchantment|Hundreds of hot-air balloons fly together at a giant festival every fall.|🎈|#66d9e8,#fcc419,#c92a2a
NY|New York|Albany|Empire State|The Statue of Liberty came from France by ship, in 350 pieces.|🗽|#ffffff,#fab005,#1c3f94
NC|North Carolina|Raleigh|Tar Heel State|The Wright brothers flew the first airplane here in 1903. It stayed up for 12 seconds.|✈️|#e7f5ff,#ffe8cc,#c92a2a
ND|North Dakota|Bismarck|Peace Garden State|Its bees make more honey than the bees in any other state.|🐝|#ffd8a8,#94d82d,#1b3a6b
OH|Ohio|Columbus|Buckeye State|Neil Armstrong, the first person to walk on the Moon, was born here.|👨‍🚀|#d0ebff,#69db7c,#1b3a6b
OK|Oklahoma|Oklahoma City|Sooner State|The world’s first parking meter was put up here in 1935. Parking cost 5 cents!|🅿️|#99e9f2,#e64980,#1b3a6b
OR|Oregon|Salem|Beaver State|Crater Lake is the deepest lake in the country. It’s inside an old volcano.|🌋|#d0bfff,#2f9e44,#1b3a6b
PA|Pennsylvania|Harrisburg|Keystone State|A groundhog named Punxsutawney Phil “predicts” the weather here every February 2.|🦫|#1864ab,#fcc419,#1b3a6b
RI|Rhode Island|Providence|Ocean State|It’s the smallest state. You can drive across it in about an hour.|⛵|#ffffff,#4dabf7,#1b3a6b
SC|South Carolina|Columbia|Palmetto State|It grows more peaches than Georgia, and Georgia is the Peach State!|🌴|#e7f5ff,#ffa94d,#1b3a6b
SD|South Dakota|Pierre|Mount Rushmore State|Each president’s face on Mount Rushmore is as tall as a six-story building.|🗿|#d0ebff,#adb5bd,#c92a2a
TN|Tennessee|Nashville|Volunteer State|It shares the most visited national park in the country, the Great Smoky Mountains.|🎸|#e6fcf5,#2b8a3e,#1b3a6b
TX|Texas|Austin|Lone Star State|The biggest group of bats in the world lives in a cave near San Antonio.|🤠|#ffffff,#1c3f94,#212529
UT|Utah|Salt Lake City|Beehive State|The Great Salt Lake is so salty that you float in it very easily.|🧂|#ffd8a8,#e8590c,#1b3a6b
VT|Vermont|Montpelier|Green Mountain State|It makes about half of all America’s maple syrup.|🍁|#2b8a3e,#1b4332,#ffffff
VA|Virginia|Richmond|Old Dominion|Eight presidents were born here, more than in any other state.|🎩|#ffffff,#d0ebff,#1c3f94
WA|Washington|Olympia|Evergreen State|It grows more apples than any other state.|🍎|#e7f5ff,#a5d8ff,#c92a2a
WV|West Virginia|Charleston|Mountain State|One of its bridges is so high that the Statue of Liberty would fit under it, with lots of room to spare.|⛰️|#1c3f94,#fcc419,#1b3a6b
WI|Wisconsin|Madison|Badger State|It makes more cheese than any other state.|🧀|#ffffff,#fab005,#c92a2a
WY|Wyoming|Cheyenne|Equality State|Fewer people live here than in any other state. It’s home to most of Yellowstone, the first national park.|🦬|#a5d8ff,#e8590c,#5c3317`
  .trim().split('\n').map((l) => { const [id, name, capital, nick, fact, pic, col] = l.split('|'); return { id, name, capital, nick, fact, pic, col: col.split(',') }; });
export const ALL = STATES.map((s) => s.id), BY = Object.fromEntries(STATES.map((s) => [s.id, s]));

// ---- points: the farther a plate is from home, the more it's worth ----
const rad = (d) => d * Math.PI / 180;
export function miles(a, b) { const [x1, y1] = PLACE[a].map(rad), [x2, y2] = PLACE[b].map(rad); return Math.round(3959 * 2 * Math.asin(Math.sqrt(Math.sin((y2 - y1) / 2) ** 2 + Math.cos(y1) * Math.cos(y2) * Math.sin((x2 - x1) / 2) ** 2))); }
export function points(id, home) { if (id === home) return 1; if (id === 'HI' || id === 'AK') return 10; const m = miles(id, home); return NEXT[home].split(' ').includes(id) || m <= 350 ? 1 : m <= 800 ? 2 : m <= 1400 ? 3 : m <= 2100 ? 4 : 5; }

// ---- a trip ---- { n: name, h: home state, p: [people], f: { TX: [who spotted it (a number in p), when] }, t: started, u: name or people changed, d: finished }
// Times are in seconds. A plate taken back stays as [-1, when], so a merge doesn't bring it back.
export const MAX_TRIPS = 30, MAX_PEOPLE = 8, now = () => Math.floor(Date.now() / 1000);
export const has = (t, id) => (t.f[id]?.[0] ?? -1) >= 0;
export const found = (t) => ALL.filter((id) => has(t, id));
export function spot(t, id, who, at = now()) { t.f[id] = [who, Math.max(at, (t.f[id]?.[1] || 0) + 1)]; }
export const unspot = (t, id) => spot(t, id, -1);
export const score = (t) => t.p.map((n, i) => { const a = found(t).filter((id) => t.f[id][0] === i); return { i, n, plates: a.length, points: a.reduce((s, id) => s + points(id, t.h), 0) }; });
export const best = (t) => found(t).sort((a, b) => points(b, t.h) - points(a, t.h) || miles(b, t.h) - miles(a, t.h))[0] || null;

// ---- everything on this account ---- { trips: { id: trip, or { x: when } once thrown away }, seen: { TX: when }, home, people }
// seen: plates from trips that were thrown away, so the all-time map never loses one
export const empty = () => ({ trips: {}, seen: {}, home: '', people: [], u: 0 });
export const text = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
function cleanTrip(v) {
  if (!v || typeof v !== 'object') return null; if (v.x) return { x: +v.x || 1 }; if (!BY[v.h] || !Array.isArray(v.p) || !v.p.length) return null;
  const p = v.p.slice(0, MAX_PEOPLE).map((n) => text(n, 14) || 'Someone'), f = {};
  for (const id of ALL) { const e = v.f?.[id]; if (Array.isArray(e) && Number.isInteger(e[0]) && e[0] >= -1 && e[0] < p.length && e[1] > 0) f[id] = [e[0], Math.floor(e[1])]; }
  return { n: text(v.n, 30) || 'Road trip', h: v.h, p, f, t: +v.t || 1, u: +v.u || 1, ...(v.d ? { d: +v.d } : {}) };
}
export function merge(a, b) {
  const o = empty();
  for (const s of [a, b]) {
    if (!s) continue; for (const id of ALL) if (s.seen?.[id] > 0) o.seen[id] = Math.min(o.seen[id] || Infinity, s.seen[id]);
    if ((+s.u || 0) >= o.u) { o.u = +s.u || 0; if (BY[s.home]) o.home = s.home; if (Array.isArray(s.people) && s.people.length) o.people = s.people.slice(0, MAX_PEOPLE).map((n) => text(n, 14)).filter(Boolean); }
    for (const [k, v0] of Object.entries(s.trips || {})) {
      const v = /^[a-z0-9]{4,16}$/.test(k) && cleanTrip(v0), w = o.trips[k]; if (!v) continue;
      if (!w || v.x || w.x) { o.trips[k] = w?.x ? w : v; continue; }
      const top = v.u > w.u ? v : w, f = {}, most = Math.max(v.p.length, w.p.length);   // people are only ever added, so the longer list has everyone
      for (const id of ALL) { const x = w.f[id], y = v.f[id]; if (x || y) f[id] = !x || (y && y[1] > x[1]) ? y : x; }
      const long = v.p.length === most ? v.p : w.p; o.trips[k] = { ...top, p: long.map((n, i) => top.p[i] ?? n), f, t: Math.min(v.t, w.t) };
    }
  }
  for (const [k] of trips(o).sort((x, y) => y[1].t - x[1].t).slice(MAX_TRIPS)) throwAway(o, k);
  const gone = Object.keys(o.trips).filter((k) => o.trips[k].x).sort((p, q) => o.trips[q].x - o.trips[p].x); for (const k of gone.slice(60)) delete o.trips[k];
  return o;
}
export const trips = (d) => Object.entries(d.trips).filter(([, t]) => !t.x);
export function throwAway(d, k) { const t = d.trips[k]; for (const id of found(t)) d.seen[id] = Math.min(d.seen[id] || Infinity, t.f[id][1]); d.trips[k] = { x: now() }; }
export function everSeen(d) { const o = {}; for (const id of Object.keys(d.seen)) o[id] = 1; for (const [, t] of trips(d)) for (const id of found(t)) o[id] = (o[id] || 0) + 1; return o; }

// ---- 🏅 badges ---- worked out from the trips, nothing extra to save
const any = (d, f) => trips(d).some(([, t]) => f(t)), all = (l) => (t) => l.split(' ').every((id) => has(t, id));
const PACIFIC = 'WA OR CA HI AK'.split(' '), ATLANTIC = 'ME NH MA RI CT NY NJ DE MD VA NC SC GA FL'.split(' ');
export const BADGES = [
  ['🚗', 'First plate', 'Spot your first plate', (d, n) => n >= 1], ['🔟', 'Ten!', 'See 10 different places', (d, n) => n >= 10], ['🌗', 'Halfway', 'See 26 different places', (d, n) => n >= 26], ['🔥', 'Forty', 'See 40 different places', (d, n) => n >= 40], ['🏆', 'All 51!', 'See every state and Washington, D.C.', (d, n) => n >= 51],
  ['⚡', 'Big trip', 'Spot 20 on one trip', (d) => any(d, (t) => found(t).length >= 20)], ['🏘️', 'Good neighbors', 'Spot every state that touches your home state on one trip', (d) => any(d, (t) => all(NEXT[t.h] || 'WA OR CA')(t))],
  ['🌊', 'Coast to coast', 'Spot a Pacific state and an Atlantic state on one trip', (d) => any(d, (t) => PACIFIC.some((x) => has(t, x)) && ATLANTIC.some((x) => has(t, x)))],
  ['🍁', 'New England', 'Spot all six on one trip: ME, NH, VT, MA, RI and CT', (d) => any(d, all('ME NH VT MA RI CT'))], ['🏜️', 'Four Corners', 'Spot UT, CO, AZ and NM on one trip', (d) => any(d, all('UT CO AZ NM'))],
  ['🚢', 'Great Lakes', 'Spot all 8 on one trip: MN, WI, IL, IN, MI, OH, PA and NY', (d) => any(d, all('MN WI IL IN MI OH PA NY'))], ['🔭', 'Long way from home', 'Spot a plate worth 4 points or more', (d) => any(d, (t) => found(t).some((id) => points(id, t.h) >= 4))],
  ['🌺', 'Aloha!', 'Spot Hawaii', (d, n, e) => e.HI], ['❄️', 'Far north', 'Spot Alaska', (d, n, e) => e.AK],
];
export function earned(d) { const e = everSeen(d), n = Object.keys(e).length; return BADGES.map((b) => !!b[3](d, n, e)); }
