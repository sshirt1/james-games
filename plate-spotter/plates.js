// 🪪 What each state's usual plate looks like now, to check one against (looked up in December 2026, mostly on Wikipedia's pages about
// each state's plates). These are our own simple drawings with the real colors, words and layout: never copy a state's artwork.
// When a state changes its plate, change its line here and move the old look to `old`.
// top, bot: the plate's colors · ink: the numbers · n: the state name's color (N: 1 when it's at the bottom) · t, b: other words at the top and
// bottom · w: their color · s: a scene (SCENE) and its color · p: a picture, in the middle (m), left (l) or right (r) · look: what to look for ·
// old: other common ones still on the road
const P = (top, bot, ink, n, o) => ({ top, bot, ink, n, ...o });
export const PLATES = {
  AL: P('#cfe9fb', '#fbd9a0', '#1c1c1c', '#1c4f9c', { b: 'www.alabama.travel', s: 'wave', c: '#4c9fc7', p: '🌅r', look: 'A beach at sunrise with black numbers, and a tiny heart in the bottom corner.' }),
  AK: P('#ffc72c', '#ffb81c', '#123a7a', '#123a7a', { b: 'The Last Frontier', p: '✨m', look: 'Bright gold with dark blue numbers and little gold-and-blue stars from the state flag.', old: 'A standing brown bear' }),
  AZ: P('#8fd3d9', '#f6b26b', '#174c33', '#ffffff', { b: 'Grand Canyon State', s: 'mtn', c: '#7b5ea7', p: '🌵r', look: 'A desert sunset: purple mountains, a cactus and dark green numbers.' }),
  AR: P('#ffffff', '#dfe6ee', '#1c1c1c', '#c0272d', { b: 'The Natural State', p: '💎m', look: 'A big sparkly diamond behind black numbers.' }),
  CA: P('#ffffff', '#ffffff', '#1b2f6b', '#d0202e', { b: 'dmv.ca.gov', script: 1, w: '#d0202e', look: 'Plain white with dark blue numbers. “California” is in red handwriting.', old: 'Black with yellow numbers' }),
  CO: P('#1f6b45', '#1f6b45', '#1f5a3c', '#1f5a3c', { N: 1, s: 'high', c: '#f4f7f5', look: 'Snowy white mountains in front of a dark green sky, with green numbers.' }),
  CT: P('#7fb2e5', '#ffffff', '#1b2f6b', '#1b2f6b', { b: 'Constitution State', look: 'Blue at the top fading to white, with a tiny map of the state in the corner.' }),
  DE: P('#0f2a5c', '#0f2a5c', '#e9b949', '#e9b949', { t: 'The First State', N: 1, look: 'Dark blue with gold numbers and no picture. Many have numbers only, no letters.' }),
  DC: P('#ffffff', '#ffffff', '#1c3f94', '#1c3f94', { b: 'End Taxation Without Representation', w: '#1c3f94', stripes: '#d0202e', look: 'White with red stripes and stars like the city’s flag, and a long sentence at the bottom.' }),
  FL: P('#ffffff', '#f3fbf0', '#17683b', '#17683b', { b: 'Sunshine State', p: '🍊m', look: 'Two oranges and white blossoms in the middle, with green letters.' }),
  GA: P('#ffffff', '#fdf3ea', '#1c1c1c', '#1c1c1c', { p: '🍑m', look: 'White with a peach in the middle and black letters. The county’s name may be at the bottom.' }),
  HI: P('#ffffff', '#ffffff', '#1c1c1c', '#1c1c1c', { b: 'Aloha State', s: 'rainbow', look: 'A big rainbow all the way across.' }),
  ID: P('#e4572e', '#ffffff', '#1c1c1c', '#1b2f6b', { t: 'Scenic', b: 'Famous Potatoes', s: 'mtn', c: '#4a7fb5', look: 'Red at the top, white in the middle and blue mountains at the bottom. It says “Famous Potatoes”!' }),
  IL: P('#9cc7ea', '#ffffff', '#b3202a', '#1c1c1c', { b: 'Land of Lincoln', s: 'city', c: '#b9d3e6', p: '🎩l', look: 'Abraham Lincoln’s face on the left, with city buildings behind red numbers.' }),
  IN: P('#cfe6f7', '#d7e8c4', '#1b2f6b', '#1b2f6b', { s: 'hill', c: '#8dbb74', p: '🌉m', look: 'A covered bridge in the countryside behind dark blue numbers.' }),
  IA: P('#8fc4ec', '#ffffff', '#1c1c1c', '#1c1c1c', { s: 'hill', c: '#5fa052', p: '🏡l', look: 'Blue sky and a green field, with a farm, city buildings and a windmill.' }),
  KS: P('#a9d3ee', '#f2cf7a', '#1c1c1c', '#1b2f6b', { b: 'To the Stars', look: 'Light blue at the top, white in the middle and gold like wheat at the bottom.', old: 'Light blue with a round gold seal' }),
  KY: P('#a9cdee', '#ffffff', '#1b2f6b', '#1b2f6b', { look: 'Light blue fading to white, with a small map of the state on the left and the county’s name on a sticker.' }),
  LA: P('#ffffff', '#ffffff', '#1c3f94', '#1c3f94', { b: 'Sportsman’s Paradise', p: '🎆m', look: 'White with blue letters and a birthday sign in the middle for America turning 250.', old: 'A pelican in the middle' }),
  ME: P('#ffffff', '#eef4f8', '#1c3f94', '#1c3f94', { b: 'Vacationland', p: '🌲l', look: 'A green pine tree and a blue star on white. It says “Vacationland”.', old: 'A little bird on a pine branch' }),
  MD: P('#ffffff', '#ffffff', '#1c1c1c', '#1c1c1c', { stripe: 'repeating-linear-gradient(115deg,#1c1c1c 0 9px,#f1b82d 9px 18px,#c0272d 18px 27px,#fff 27px 36px)', look: 'Part of the state flag across the bottom: black, gold, red and white.' }),
  MA: P('#ffffff', '#ffffff', '#c0272d', '#1c3f94', { b: 'The Spirit of America', w: '#1c3f94', look: 'Plain white with red numbers. The words are blue.' }),
  MI: P('#ffffff', '#ffffff', '#1b2f6b', '#1c5fa8', { t: 'Pure Michigan', b: 'michigan.org', s: 'wave', c: '#1c5fa8', w: '#ffffff', tw: '#1c5fa8', look: 'White with a blue wave along the bottom.', old: 'A long bridge across the water' }),
  MN: P('#cfe6f7', '#ffffff', '#1c1c1c', '#1b2f6b', { b: '10,000 lakes', s: 'wave', c: '#6fb1da', p: '🌲r', look: 'A lake with trees around it, and “10,000 lakes” at the bottom.' }),
  MS: P('#ffffff', '#ffffff', '#1b2f6b', '#1b2f6b', { p: '🌼m', look: 'A white flower on a blue circle in the middle: a magnolia.', old: 'A big gold state seal' }),
  MO: P('#ffffff', '#ffffff', '#1b2f6b', '#ffffff', { b: 'Show Me State', band: '#c0272d', s: 'wave', c: '#1c3f94', w: '#ffffff', look: 'White, with a red wave at the top and a blue wave at the bottom.' }),
  MT: P('#1d4f91', '#1d4f91', '#ffffff', '#ffffff', { t: 'Treasure State', N: 1, p: '🐃m', look: 'Blue with white numbers, a white outline of the state and a little buffalo skull.', old: 'Montana has lots: some show mountains or a sunset' }),
  NE: P('#f3f1ea', '#ffffff', '#1b2f6b', '#1b2f6b', { s: 'mosaic', c: '#d9b36a', look: 'A pale pattern of tiny tiles behind dark blue numbers, like a mosaic floor.' }),
  NV: P('#a8d8ee', '#dff1f8', '#1c1c1c', '#1b2f6b', { b: 'Home Means Nevada', s: 'mtn', c: '#a86f9b', w: '#ffffff', look: 'Sky blue with a colorful row of mountains along the bottom.' }),
  NH: P('#d5ecd2', '#ffffff', '#1f6b45', '#1f6b45', { b: 'Live Free or Die', p: '🗿l', look: 'Green letters and a rocky cliff that looks like an old man’s face.' }),
  NJ: P('#f7e06e', '#fffbe0', '#1c1c1c', '#1c1c1c', { b: 'Garden State', look: 'Yellow at the top fading to pale yellow, with a tiny map of the state in the middle.' }),
  NM: P('#f9c62b', '#f9c62b', '#c0272d', '#c0272d', { b: 'Land of Enchantment', p: '☀️m', look: 'Bright yellow with red numbers and a red sun sign.', old: 'Bright turquoise with yellow numbers' }),
  NY: P('#ffffff', '#ffffff', '#1b2f6b', '#1b2f6b', { b: 'Excelsior', s: 'city', c: '#9fb8d6', p: '🗽m', look: 'White with dark blue numbers. A strip of pictures at the bottom shows the Statue of Liberty and Niagara Falls.', old: 'Gold with dark blue numbers' }),
  NC: P('#e3f0fa', '#ffffff', '#1c3f94', '#c0272d', { t: 'First in Flight', s: 'grass', c: '#d8c48a', p: '✈️r', look: 'The Wright brothers’ airplane flying over a sandy beach.', old: '“First in Freedom” or “In God We Trust” at the top' }),
  ND: P('#a9d6ef', '#f3d9a2', '#1c1c1c', '#1c1c1c', { t: 'Legendary', b: 'Peace Garden State', s: 'hill', c: '#c9a24f', p: '🦬l', look: 'A buffalo on the prairie under a light blue sky.' }),
  OH: P('#f7c777', '#bfe0f2', '#1b2f6b', '#1b2f6b', { b: 'Birthplace of Aviation', s: 'hill', c: '#7fb069', p: '🌄m', look: 'A busy picture: a big sunrise, a city, fields and an airplane pulling a banner.' }),
  OK: P('#b3262e', '#b3262e', '#ffffff', '#ffffff', { b: 'Imagine That', s: 'hill', c: '#2d6fa8', w: '#ffffff', look: 'Red with white numbers and blue shapes along the bottom.', old: 'Blue and white with a flying bird' }),
  OR: P('#d9d2ea', '#ffffff', '#1b2f6b', '#1b2f6b', { s: 'mtn', c: '#a394c9', p: '🌲m', look: 'A big green fir tree in the middle with purple mountains behind.' }),
  PA: P('#ffffff', '#ffffff', '#1c3f94', '#1c3f94', { b: 'Let Freedom Ring', p: '🔔m', look: 'White and blue with the Liberty Bell in the background.', old: 'Blue at the top, white, then yellow at the bottom' }),
  RI: P('#dcebf7', '#ffffff', '#14305e', '#14305e', { b: 'Ocean State', s: 'wave', c: '#8fbfe0', p: '⚓l', look: 'Rolling blue ocean waves and a small anchor.', old: 'One big blue wave' }),
  SC: P('#ffffff', '#ffffff', '#1c1c1c', '#1b2f6b', { b: 'Where the Revolutionary War Was Won', p: '🌴m', look: 'White with black letters, a palm tree and a long sentence about the Revolutionary War.', old: 'Blue and gold sky with a palm tree: “While I breathe, I hope”' }),
  SD: P('#a9d3f0', '#e6eef3', '#1c1c1c', '#1b2f6b', { b: 'Great Faces. Great Places.', s: 'rock', c: '#b8b2a6', p: '🗿r', look: 'Mount Rushmore: four presidents’ faces in rock under a blue sky.' }),
  TN: P('#16376f', '#16376f', '#ffffff', '#ffffff', { t: 'The Volunteer State', p: '✴️m', look: 'Dark blue with white numbers, and three white stars in a circle. The county’s name is at the bottom.', old: 'Green hills' }),
  TX: P('#ffffff', '#ffffff', '#1c1c1c', '#1c1c1c', { b: 'The Lone Star State', p: '★l', look: 'Plain white with black letters and one black star in the top corner.' }),
  UT: P('#cfe6f7', '#ffffff', '#1b2f6b', '#1b2f6b', { t: 'Life Elevated', b: 'Greatest Snow on Earth', s: 'peaks', c: '#eef5fb', p: '⛷️l', look: 'A skier zooming down a snowy mountain, or a big red rock arch: both are common.' }),
  VT: P('#1f6b45', '#1f6b45', '#ffffff', '#ffffff', { b: 'Green Mountain State', look: 'Dark green with white numbers and a small white tree in the corner.' }),
  VA: P('#ffffff', '#ffffff', '#1c3f94', '#1c3f94', { b: 'Virginia is for Lovers', p: '❤️r', heart: 1, look: 'Plain white with blue letters. The words at the bottom have a small red heart.' }),
  WA: P('#ffffff', '#ffffff', '#1b2f6b', '#c0272d', { b: 'Evergreen State', w: '#c0272d', s: 'peaks', c: '#bcdcf0', look: 'A pale blue snowy mountain behind the numbers. “Washington” is in red.' }),
  WV: P('#ffffff', '#ffffff', '#1b2f6b', '#ffffff', { b: 'Wild, Wonderful', band: '#1b2f6b', look: 'White with a dark blue bar at the top and a tiny map of the state in the middle.', old: 'The same blue bar with a gold one at the bottom' }),
  WI: P('#ffffff', '#ffffff', '#1c1c1c', '#c0272d', { b: 'America’s Dairyland', s: 'hill', c: '#e4eedc', p: '🏡r', look: 'White, with a little farm, a lake and a flying goose at the top.' }),
  WY: P('#16294f', '#16294f', '#ffffff', '#ffffff', { t: 'That’s WY', p: '🐎m', rim: '#c0272d', look: 'Dark blue with a red and white edge, a buffalo and a cowboy on a bucking horse.', old: 'The cowboy with a mountain lake behind him' }),
};
const SCENE = {
  mtn: (c) => `<path d="M0 100V78l22-14 20 9 26-20 24 17 22-12 28 15 24-17 34 20v24z" fill="${c}"/>`,
  peaks: (c) => `<path d="M0 100V62l26-24 14 11 26-30 22 24 18-16 30 27 22-19 42 33v32z" fill="${c}"/>`,
  high: (c) => `<path d="M0 100V34l22-14 16 8 22-18 24 14 20-10 28 15 24-12 44 18v65z" fill="${c}"/>`,
  hill: (c) => `<path d="M0 100V80q50-16 100-4t100-3v27z" fill="${c}"/>`, grass: (c) => `<path d="M0 100V86q60-9 200-2v16z" fill="${c}"/>`,
  wave: (c) => `<path d="M0 100V80q25-12 50 0t50 0 50 0 50 0v20z" fill="${c}"/>`,
  city: (c) => `<path d="M0 100V74h14V62h12v14h12V52h10v20h16V46h8v28h16V60h14v14h12V42h4v-7h4v7h6v32h14V58h12v16h16V66h24v34z" fill="${c}"/>`,
  rock: (c) => `<path d="M92 100q6-40 18-48 8-14 20-8 9-12 22-3 10-10 22 1 14-3 26 12v46z" fill="${c}"/>`,
  rainbow: () => ['#e5534b', '#f0a13a', '#f3dc5a', '#6cc07a', '#5aa5e0', '#9a7fd1'].map((c, i) => `<path d="M${-6 + i * 5} 104Q100 ${-30 + i * 11} ${206 - i * 5} 104" fill="none" stroke="${c}" stroke-width="6" opacity=".6"/>`).join(''),
  mosaic: (c) => Array.from({ length: 60 }, (_, i) => `<rect x="${(i % 15) * 14 - 3}" y="${Math.floor(i / 15) * 27 + (i % 3) * 5}" width="10" height="10" fill="${i % 4 ? '#e3e6ea' : c}" opacity=".55" transform="rotate(${i * 37 % 45} ${(i % 15) * 14} ${Math.floor(i / 15) * 27})"/>`).join(''),
};
// the drawing, as HTML (the look is in style.css)
export function plate(s) {
  const p = PLATES[s.id], [pic, at] = p.p ? [p.p.slice(0, -1), p.p.at(-1)] : ['', ''], name = `<small class="${p.script ? 'scr' : ''}" style="color:${p.n}">${s.id === 'DC' ? 'Washington, DC' : s.name}</small>`, em = (x, c) => (x ? `<em style="color:${c}">${x}</em>` : ''), i = pic ? `<i>${pic}</i>` : '';
  const word = p.w || (p.s && ['hill', 'wave', 'mtn'].includes(p.s) && !p.w ? '#1c1c1c' : p.ink);
  return `<div class="plate" role="img" aria-label="A drawing of a ${s.name} plate" style="background:linear-gradient(${p.top},${p.bot});${p.rim ? `border-color:${p.rim};` : ''}"><svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">${p.s ? SCENE[p.s](p.c) : ''}${p.band ? `<path d="M0 0h200v25${p.band === '#c0272d' ? 'q-50 9-100-2t-100 3' : 'h-200'}z" fill="${p.band}"/>` : ''}${p.stripes ? `<path d="M0 6h26v5H0zm0 9h26v5H0zM174 6h26v5h-26zm0 9h26v5h-26z" fill="${p.stripes}"/>` : ''}</svg>${p.stripe ? `<u style="background:${p.stripe}"></u>` : ''}
    <span class="pt">${p.N ? em(p.t, p.n) : `${p.t && p.t.length < 11 ? em(p.t, p.n) : ''}${name}${p.t && p.t.length >= 11 ? em(p.t, p.tw || p.ink) : ''}`}</span><b style="color:${p.ink}">${at === 'l' ? i : ''}ABC${at === 'm' ? i : ' '}123${at === 'r' ? i : ''}</b><span class="pb">${p.N ? name : em(p.b, word)}</span></div>`;
}
// real photos, for when there's a signal
export const photos = (s) => 'https://en.wikipedia.org/wiki/Vehicle_registration_plates_of_' + ({ GA: 'Georgia_(U.S._state)', WA: 'Washington_(state)', DC: 'Washington,_D.C.' }[s.id] || s.name.replace(/ /g, '_'));
