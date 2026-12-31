// 🎨 Pinball's themes: the same table dressed up five ways. A theme only changes colors, pictures, words and sounds, never the
// physics, so a score means the same in every theme. Saves hold a theme by its id: never rename one.
// All pictures are emoji or shapes drawn in code (game.js), and every name here is our own.
const T = (o) => o;
export const THEMES = [
  T({
    id: 'space', name: 'Star Voyage', e: '🚀', blurb: 'Planets, comets and a wormhole',
    bg: ['#060a24', '#1b0f4a'], field: ['#10184a', '#24125c'], wall: '#7fd6ff', lane: '#ffd43b', flip: '#ff5c9a', sling: '#e64980', ball: ['#ffffff', '#8f9bc0'], ink: '#eaf2ff', deco: 'stars',
    bumpers: [['🪐', '#7048e8'], ['🌍', '#1c7ed6'], ['☀️', '#f08c00']], hole: ['🌀', 'wormhole'], word: 'ROCKET', lanes: 'star gates', loop: 'comet loop', targetColor: '#ffd43b',
    ranks: ['Star Rookie', 'Moon Walker', 'Comet Rider', 'Planet Hopper', 'Star Pilot', 'Galaxy Hero', 'Nebula Ace', 'Cosmic Legend'],
    say: { launch: 'Blast off! 🚀', save: '🛡️ Shield! Ball saved', multi: '☄️ Meteor shower! Multiball!', extra: '⭐ Extra ball!', mult: (m) => `⚡ Warp speed: points ×${m}`, word: '🚀 ROCKET! +5,000', hole: '🌀 Into the wormhole!', loop: '☄️ Comet loop!', drain: 'Lost in space…', ball: (n) => `Ball ${n}: ready to fly`, nudge: '🌌 A space breeze!' },
    missions: { bumper: (n) => `Bounce off ${n} planets`, lanes: (n) => n > 1 ? `Light the star gates ${n} times` : 'Light all 3 star gates', target: (n) => `Light ${n} ROCKET letters`, hole: (n) => n > 1 ? `Fly into the wormhole ${n} times` : 'Fly into the wormhole', loop: (n) => n > 1 ? `Ride the comet loop ${n} times` : 'Ride the comet loop up the left side', word: (n) => n > 1 ? `Spell ROCKET ${n} times` : 'Spell ROCKET' },
    snd: { wave: 'square', notes: [262, 330, 392, 523, 659, 784], vol: .07 },
  }),
  T({
    id: 'sports', name: 'Big Game', e: '🏟️', blurb: 'Balls, goals and a victory lap',
    bg: ['#0b3d1f', '#155d2c'], field: ['#2b8a3e', '#237032'], wall: '#ffffff', lane: '#ffd43b', flip: '#1c7ed6', sling: '#e03131', ball: ['#ffffff', '#adb5bd'], ink: '#ffffff', deco: 'field',
    bumpers: [['⚽', '#e03131'], ['🏀', '#f76707'], ['🏈', '#1971c2']], hole: ['🥅', 'goal'], word: 'CHAMPS', lanes: 'top lanes', loop: 'victory lap', targetColor: '#ffd43b',
    ranks: ['Rookie', 'Benchwarmer', 'Starter', 'Team Player', 'Captain', 'All-Star', 'MVP', 'Hall of Famer'],
    say: { launch: 'Kickoff! 🏈', save: '⏱️ Time out! Ball saved', multi: '🎉 Overtime! Multiball!', extra: '⭐ Extra ball!', mult: (m) => `🔥 On fire: points ×${m}`, word: '🏆 CHAMPS! +5,000', hole: '🥅 GOAL!', loop: '🏃 Victory lap!', drain: 'Out of bounds…', ball: (n) => `Ball ${n}: your serve`, nudge: '📣 The crowd cheers!' },
    missions: { bumper: (n) => `Bounce off ${n} balls`, lanes: (n) => n > 1 ? `Light the top lanes ${n} times` : 'Light all 3 top lanes', target: (n) => `Light ${n} CHAMPS letters`, hole: (n) => n > 1 ? `Score ${n} goals` : 'Score a goal', loop: (n) => n > 1 ? `Run ${n} victory laps` : 'Run a victory lap up the left side', word: (n) => n > 1 ? `Spell CHAMPS ${n} times` : 'Spell CHAMPS' },
    snd: { wave: 'triangle', notes: [294, 370, 440, 587, 740, 880], vol: .1, whistle: true },
  }),
  T({
    id: 'animals', name: 'Jungle Jam', e: '🦁', blurb: 'Lions, monkeys and a cozy den',
    bg: ['#12351a', '#2b5d1e'], field: ['#3a6b24', '#244a17'], wall: '#ffe066', lane: '#ff922b', flip: '#f08c00', sling: '#a9e34b', ball: ['#fff4e6', '#c9a27a'], ink: '#fff9db', deco: 'jungle',
    bumpers: [['🦁', '#f59f00'], ['🐘', '#868e96'], ['🐒', '#a0522d']], hole: ['🐾', 'den'], word: 'SAFARI', lanes: 'jungle paths', loop: 'vine swing', targetColor: '#ff922b',
    ranks: ['Cub', 'Explorer', 'Tracker', 'Ranger', 'Zookeeper', 'Wild One', 'Jungle Hero', 'Animal Legend'],
    say: { launch: 'ROAR! 🦁', save: '🐘 An elephant saved your ball!', multi: '🦓 Stampede! Multiball!', extra: '⭐ Extra ball!', mult: (m) => `🐆 Cheetah speed: points ×${m}`, word: '🦒 SAFARI! +5,000', hole: '🐾 Into the den!', loop: '🐒 Vine swing!', drain: 'Gone into the bushes…', ball: (n) => `Ball ${n}: into the jungle`, nudge: '🐒 A monkey gave it a push!' },
    missions: { bumper: (n) => `Bounce off ${n} animals`, lanes: (n) => n > 1 ? `Light the jungle paths ${n} times` : 'Light all 3 jungle paths', target: (n) => `Light ${n} SAFARI letters`, hole: (n) => n > 1 ? `Visit the den ${n} times` : 'Visit the den', loop: (n) => n > 1 ? `Take ${n} vine swings` : 'Take a vine swing up the left side', word: (n) => n > 1 ? `Spell SAFARI ${n} times` : 'Spell SAFARI' },
    snd: { wave: 'triangle', notes: [196, 247, 294, 392, 494, 587], vol: .12 },
  }),
  T({
    id: 'ocean', name: 'Deep Dive', e: '🐠', blurb: 'Octopus, crabs and a treasure clam',
    bg: ['#04223f', '#063a5e'], field: ['#0b5a8a', '#073b63'], wall: '#99e9f2', lane: '#ffd8a8', flip: '#ff8787', sling: '#20c997', ball: ['#ffffff', '#a5d8ff'], ink: '#e3fafc', deco: 'bubbles',
    bumpers: [['🐙', '#cc5de8'], ['🐡', '#fab005'], ['🦀', '#fa5252']], hole: ['🐚', 'treasure clam'], word: 'SHARKS', lanes: 'coral lanes', loop: 'whirlpool', targetColor: '#ffd8a8',
    ranks: ['Minnow', 'Snorkeler', 'Diver', 'Reef Explorer', 'Sub Pilot', 'Ocean Ranger', 'Deep Sea Hero', 'Sea Legend'],
    say: { launch: 'Splash! 🌊', save: '🐬 A dolphin saved your ball!', multi: '🐟 School of fish! Multiball!', extra: '⭐ Extra ball!', mult: (m) => `🌊 Big wave: points ×${m}`, word: '🦈 SHARKS! +5,000', hole: '🐚 Treasure!', loop: '🌀 Whirlpool!', drain: 'Swept away…', ball: (n) => `Ball ${n}: dive in`, nudge: '🫧 A bubble lifted it!' },
    missions: { bumper: (n) => `Bounce off ${n} sea creatures`, lanes: (n) => n > 1 ? `Light the coral lanes ${n} times` : 'Light all 3 coral lanes', target: (n) => `Light ${n} SHARKS letters`, hole: (n) => n > 1 ? `Open the treasure clam ${n} times` : 'Open the treasure clam', loop: (n) => n > 1 ? `Ride the whirlpool ${n} times` : 'Ride the whirlpool up the left side', word: (n) => n > 1 ? `Spell SHARKS ${n} times` : 'Spell SHARKS' },
    snd: { wave: 'sine', notes: [220, 277, 330, 440, 554, 659], vol: .16, slide: true },
  }),
  T({
    id: 'candy', name: 'Sweet Shop', e: '🍭', blurb: 'Donuts, cupcakes and a cookie jar',
    bg: ['#4a1238', '#7a1f5c'], field: ['#f783ac', '#d6336c'], wall: '#fff0f6', lane: '#ffd43b', flip: '#7048e8', sling: '#66d9e8', ball: ['#ffffff', '#ffc9de'], ink: '#fff0f6', deco: 'sprinkles',
    bumpers: [['🍩', '#f06595'], ['🧁', '#845ef7'], ['🍭', '#22b8cf']], hole: ['🍪', 'cookie jar'], word: 'SWEETS', lanes: 'sugar lanes', loop: 'sugar rush', targetColor: '#ffd43b',
    ranks: ['Sprinkle', 'Gumdrop', 'Cupcake', 'Lollipop', 'Candy Chef', 'Sugar Star', 'Dessert Hero', 'Sweet Legend'],
    say: { launch: 'Yum! 🍭', save: '🧁 Sprinkle save! Ball saved', multi: '🍬 Candy rain! Multiball!', extra: '⭐ Extra ball!', mult: (m) => `🍫 Extra sweet: points ×${m}`, word: '🍬 SWEETS! +5,000', hole: '🍪 Into the cookie jar!', loop: '🍭 Sugar rush!', drain: 'Melted away…', ball: (n) => `Ball ${n}: sweet start`, nudge: '🍬 A sprinkle bump!' },
    missions: { bumper: (n) => `Bounce off ${n} treats`, lanes: (n) => n > 1 ? `Light the sugar lanes ${n} times` : 'Light all 3 sugar lanes', target: (n) => `Light ${n} SWEETS letters`, hole: (n) => n > 1 ? `Fill the cookie jar ${n} times` : 'Drop into the cookie jar', loop: (n) => n > 1 ? `Take ${n} sugar rushes` : 'Take a sugar rush up the left side', word: (n) => n > 1 ? `Spell SWEETS ${n} times` : 'Spell SWEETS' },
    snd: { wave: 'sine', notes: [523, 659, 784, 1047, 1319, 1568], vol: .1 },
  }),
];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
export const rankOf = (th, done) => th.ranks[Math.min(th.ranks.length - 1, done)];
