// Pocket Pet rules: how the pet's needs go down over time and what each care action does.
// The real pet lives in Supabase (supabase/pocket_pet.sql does the same sums on the server, so nobody can
// cheat by changing their clock). This file is used to draw the meters smoothly between server calls,
// for the ?demo mode, and by test/pet.test.js, which checks that it matches the SQL.
//
// The big promise: every need lasts 30 hours from full, so one visit a day is always enough (with time to spare).
// Going away? ⏸️ Pause freezes everything until you come back. Energy never makes it sick: a tired pet just falls asleep by itself.
// Care only ever makes things better. Nothing bad happens before a need reaches 0, and the worst thing that
// happens then is a tummy ache (sick): the pet waits for 💊, it never runs away or dies.

export const HOURS_TO_EMPTY = 30;     // a full need takes 30 hours to run out while awake
export const SLEEP_SLOW = 0.5;        // asleep, food/fun/clean go down half as fast (so a tucked-in pet lasts 60 hours)
export const SLEEP_FILL_HOURS = 1;    // asleep, energy goes from 0 to full in an hour
export const NEEDS = ['food', 'fun', 'clean', 'energy'];
export const START_COINS = 20;
export const PLAY_COINS_PER_GAME = 25;
export const PLAY_COINS_PER_DAY = 60;
export const PET_FUN = 5;
export const HEART_FUN = 10;
export const TREAT_FOOD = 15, TREAT_FUN = 20;
export const GIFT_MIN = 10, GIFT_MAX = 25, GIFT_ITEM_CHANCE = 0.25, GIFT_ITEM_MAX_PRICE = 40;

export const SHAPES = ['blob', 'kitty', 'bunny', 'bear', 'dino', 'octo'];
export const COLORS = ['#ff8fab', '#ffb347', '#ffd43b', '#8ce99a', '#38d9a9', '#66d9e8', '#74c0fc', '#b197fc', '#e599f7', '#ced4da',
  '#ff6b6b', '#ffa94d', '#c0eb75', '#20c997', '#4dabf7', '#748ffc', '#da77f2', '#f783ac', '#a9805b', '#495057'];
export const PATTERNS = ['plain', 'spots', 'stripes', 'belly', 'hearts', 'stars', 'patch', 'socks'];
export const EYES = ['round', 'sparkle', 'big', 'lashes'];

// Everything in the shop. supabase/pocket_pet.sql has the same ids, kinds and prices (the test checks).
export const CATALOG = [
  // hats (on the head)
  { id: 'bow', kind: 'hat', emoji: '🎀', name: 'Bow', price: 15 },
  { id: 'flower', kind: 'hat', emoji: '🌸', name: 'Flower', price: 15 },
  { id: 'daisy', kind: 'hat', emoji: '🌼', name: 'Daisy', price: 10 },
  { id: 'hibiscus', kind: 'hat', emoji: '🌺', name: 'Hibiscus', price: 12 },
  { id: 'sunflower', kind: 'hat', emoji: '🌻', name: 'Sunflower', price: 14 },
  { id: 'clover', kind: 'hat', emoji: '🍀', name: 'Lucky clover', price: 10 },
  { id: 'leaf', kind: 'hat', emoji: '🍁', name: 'Fall leaf', price: 10 },
  { id: 'feather', kind: 'hat', emoji: '🪶', name: 'Feather', price: 12 },
  { id: 'starclip', kind: 'hat', emoji: '🌟', name: 'Star clip', price: 15 },
  { id: 'moon', kind: 'hat', emoji: '🌙', name: 'Moon clip', price: 15 },
  { id: 'snowflake', kind: 'hat', emoji: '❄️', name: 'Snowflake', price: 12 },
  { id: 'butterfly', kind: 'hat', emoji: '🦋', name: 'Butterfly', price: 18 },
  { id: 'ladybug', kind: 'hat', emoji: '🐞', name: 'Ladybug', price: 14 },
  { id: 'bee', kind: 'hat', emoji: '🐝', name: 'Bee', price: 14 },
  { id: 'cherries', kind: 'hat', emoji: '🍒', name: 'Cherries', price: 12 },
  { id: 'lollipop', kind: 'hat', emoji: '🍭', name: 'Lollipop', price: 14 },
  { id: 'balloon', kind: 'hat', emoji: '🎈', name: 'Balloon', price: 16 },
  { id: 'cap', kind: 'hat', emoji: '🧢', name: 'Cap', price: 20 },
  { id: 'sunhat', kind: 'hat', emoji: '👒', name: 'Sun hat', price: 25 },
  { id: 'helmet', kind: 'hat', emoji: '⛑️', name: 'Helmet', price: 25 },
  { id: 'beanie', kind: 'hat', emoji: '🧶', name: 'Beanie', price: 22 },
  { id: 'party', kind: 'hat', emoji: '🥳', name: 'Party hat', price: 25 },
  { id: 'strawberry', kind: 'hat', emoji: '🍓', name: 'Strawberry hat', price: 18 },
  { id: 'mushroom', kind: 'hat', emoji: '🍄', name: 'Mushroom hat', price: 22 },
  { id: 'pumpkin', kind: 'hat', emoji: '🎃', name: 'Pumpkin hat', price: 24 },
  { id: 'cactus', kind: 'hat', emoji: '🌵', name: 'Cactus', price: 20 },
  { id: 'rainbow', kind: 'hat', emoji: '🌈', name: 'Rainbow', price: 30 },
  { id: 'cloud', kind: 'hat', emoji: '☁️', name: 'Cloud', price: 18 },
  { id: 'chick', kind: 'hat', emoji: '🐥', name: 'Baby chick', price: 28 },
  { id: 'frog', kind: 'hat', emoji: '🐸', name: 'Frog friend', price: 28 },
  { id: 'bird', kind: 'hat', emoji: '🐦', name: 'Bird friend', price: 28 },
  { id: 'snail', kind: 'hat', emoji: '🐌', name: 'Snail friend', price: 24 },
  { id: 'turtle', kind: 'hat', emoji: '🐢', name: 'Turtle friend', price: 30 },
  { id: 'crab', kind: 'hat', emoji: '🦀', name: 'Crab friend', price: 30 },
  { id: 'octopus', kind: 'hat', emoji: '🐙', name: 'Octopus friend', price: 32 },
  { id: 'cupcakehat', kind: 'hat', emoji: '🧁', name: 'Cupcake hat', price: 20 },
  { id: 'cakehat', kind: 'hat', emoji: '🎂', name: 'Birthday cake', price: 30 },
  { id: 'donuthat', kind: 'hat', emoji: '🍩', name: 'Donut hat', price: 20 },
  { id: 'catears', kind: 'hat', emoji: '🐱', name: 'Cat ears', price: 30 },
  { id: 'antenna', kind: 'hat', emoji: '👽', name: 'Antennas', price: 30 },
  { id: 'devil', kind: 'hat', emoji: '😈', name: 'Little horns', price: 32 },
  { id: 'headphones', kind: 'hat', emoji: '🎧', name: 'Headphones', price: 35 },
  { id: 'propeller', kind: 'hat', emoji: '🚁', name: 'Propeller cap', price: 38 },
  { id: 'tophat', kind: 'hat', emoji: '🎩', name: 'Top hat', price: 40 },
  { id: 'chef', kind: 'hat', emoji: '👨‍🍳', name: 'Chef hat', price: 40 },
  { id: 'santa', kind: 'hat', emoji: '🎅', name: 'Santa hat', price: 40 },
  { id: 'flowercrown', kind: 'hat', emoji: '💐', name: 'Flower crown', price: 42 },
  { id: 'halo', kind: 'hat', emoji: '😇', name: 'Halo', price: 45 },
  { id: 'cowboy', kind: 'hat', emoji: '🤠', name: 'Cowboy hat', price: 45 },
  { id: 'gradcap', kind: 'hat', emoji: '🎓', name: 'Smart hat', price: 50 },
  { id: 'pirate', kind: 'hat', emoji: '🏴‍☠️', name: 'Pirate hat', price: 55 },
  { id: 'viking', kind: 'hat', emoji: '⚔️', name: 'Viking helmet', price: 60 },
  { id: 'crown', kind: 'hat', emoji: '👑', name: 'Crown', price: 60 },
  { id: 'wizard', kind: 'hat', emoji: '🧙', name: 'Wizard hat', price: 70 },
  { id: 'horn', kind: 'hat', emoji: '🦄', name: 'Unicorn horn', price: 80 },
  // extras (on the face or neck, worn with a hat)
  { id: 'glasses', kind: 'extra', emoji: '🕶️', name: 'Cool glasses', price: 30 },
  { id: 'nerdglasses', kind: 'extra', emoji: '👓', name: 'Round glasses', price: 25 },
  { id: 'heartglasses', kind: 'extra', emoji: '😍', name: 'Heart glasses', price: 35 },
  { id: 'starglasses', kind: 'extra', emoji: '🤩', name: 'Star glasses', price: 35 },
  { id: 'monocle', kind: 'extra', emoji: '🧐', name: 'Monocle', price: 40 },
  { id: 'goggles', kind: 'extra', emoji: '🥽', name: 'Goggles', price: 30 },
  { id: 'mustache', kind: 'extra', emoji: '👨', name: 'Mustache', price: 25 },
  { id: 'clownnose', kind: 'extra', emoji: '🤡', name: 'Clown nose', price: 15 },
  { id: 'bowtie', kind: 'extra', emoji: '🎀', name: 'Bow tie', price: 20 },
  { id: 'necktie', kind: 'extra', emoji: '👔', name: 'Necktie', price: 22 },
  { id: 'scarf', kind: 'extra', emoji: '🧣', name: 'Scarf', price: 25 },
  { id: 'bandana', kind: 'extra', emoji: '🟥', name: 'Bandana', price: 20 },
  { id: 'medal', kind: 'extra', emoji: '🏅', name: 'Gold medal', price: 35 },
  { id: 'bell', kind: 'extra', emoji: '🔔', name: 'Bell collar', price: 18 },
  { id: 'lei', kind: 'extra', emoji: '🌺', name: 'Flower lei', price: 30 },
  { id: 'necklace', kind: 'extra', emoji: '📿', name: 'Bead necklace', price: 22 },
  { id: 'pearls', kind: 'extra', emoji: '⚪', name: 'Pearls', price: 40 },
  { id: 'gem', kind: 'extra', emoji: '💎', name: 'Gem necklace', price: 60 },
  { id: 'heartpendant', kind: 'extra', emoji: '💖', name: 'Heart necklace', price: 30 },
  { id: 'ribbon', kind: 'extra', emoji: '🎗️', name: 'Ribbon', price: 15 },
  // rooms
  { id: 'garden', kind: 'room', emoji: '🌻', name: 'Garden', price: 50 },
  { id: 'flowers', kind: 'room', emoji: '🌷', name: 'Flower field', price: 50 },
  { id: 'forest', kind: 'room', emoji: '🌲', name: 'Forest', price: 60 },
  { id: 'farm', kind: 'room', emoji: '🚜', name: 'Farm', price: 60 },
  { id: 'playground', kind: 'room', emoji: '🛝', name: 'Playground', price: 60 },
  { id: 'beach', kind: 'room', emoji: '🏖️', name: 'Beach', price: 80 },
  { id: 'snow', kind: 'room', emoji: '⛄', name: 'Snowy hill', price: 80 },
  { id: 'autumn', kind: 'room', emoji: '🍂', name: 'Autumn park', price: 70 },
  { id: 'camping', kind: 'room', emoji: '🏕️', name: 'Campsite', price: 70 },
  { id: 'kitchen', kind: 'room', emoji: '🍳', name: 'Kitchen', price: 70 },
  { id: 'library', kind: 'room', emoji: '📚', name: 'Library', price: 75 },
  { id: 'bakery', kind: 'room', emoji: '🥐', name: 'Bakery', price: 80 },
  { id: 'desert', kind: 'room', emoji: '🏜️', name: 'Desert', price: 80 },
  { id: 'arctic', kind: 'room', emoji: '🐧', name: 'Arctic', price: 90 },
  { id: 'jungle', kind: 'room', emoji: '🌴', name: 'Jungle', price: 90 },
  { id: 'candy', kind: 'room', emoji: '🍭', name: 'Candy land', price: 100 },
  { id: 'rainbow-land', kind: 'room', emoji: '🌈', name: 'Rainbow land', price: 100 },
  { id: 'city', kind: 'room', emoji: '🏙️', name: 'City at night', price: 100 },
  { id: 'underwater', kind: 'room', emoji: '🐠', name: 'Under the sea', price: 110 },
  { id: 'clouds', kind: 'room', emoji: '☁️', name: 'Cloud kingdom', price: 110 },
  { id: 'disco', kind: 'room', emoji: '🪩', name: 'Disco party', price: 110 },
  { id: 'pirate-ship', kind: 'room', emoji: '🏴‍☠️', name: 'Pirate ship', price: 120 },
  { id: 'dinoland', kind: 'room', emoji: '🦕', name: 'Dino land', price: 120 },
  { id: 'space', kind: 'room', emoji: '🚀', name: 'Outer space', price: 120 },
  { id: 'castle', kind: 'room', emoji: '🏰', name: 'Castle', price: 150 },
  // treats (fed straight away)
  { id: 'cookie', kind: 'treat', emoji: '🍪', name: 'Cookie', price: 3 },
  { id: 'melon', kind: 'treat', emoji: '🍉', name: 'Melon', price: 3 },
  { id: 'icecream', kind: 'treat', emoji: '🍦', name: 'Ice cream', price: 4 },
  { id: 'donut', kind: 'treat', emoji: '🍩', name: 'Donut', price: 4 },
  { id: 'cupcake', kind: 'treat', emoji: '🧁', name: 'Cupcake', price: 5 },
  { id: 'pizza', kind: 'treat', emoji: '🍕', name: 'Pizza', price: 5 },
  { id: 'strawberry-treat', kind: 'treat', emoji: '🍓', name: 'Strawberries', price: 2 },
  { id: 'banana', kind: 'treat', emoji: '🍌', name: 'Banana', price: 2 },
  { id: 'grapes', kind: 'treat', emoji: '🍇', name: 'Grapes', price: 2 },
  { id: 'cherry', kind: 'treat', emoji: '🍒', name: 'Cherries', price: 3 },
  { id: 'peach', kind: 'treat', emoji: '🍑', name: 'Peach', price: 3 },
  { id: 'pineapple', kind: 'treat', emoji: '🍍', name: 'Pineapple', price: 3 },
  { id: 'mango', kind: 'treat', emoji: '🥭', name: 'Mango', price: 3 },
  { id: 'cake', kind: 'treat', emoji: '🍰', name: 'Cake', price: 5 },
  { id: 'birthday', kind: 'treat', emoji: '🎂', name: 'Birthday cake', price: 8 },
  { id: 'chocolate', kind: 'treat', emoji: '🍫', name: 'Chocolate', price: 4 },
  { id: 'candy-treat', kind: 'treat', emoji: '🍬', name: 'Candy', price: 2 },
  { id: 'lolly', kind: 'treat', emoji: '🍭', name: 'Lollipop', price: 3 },
  { id: 'pudding', kind: 'treat', emoji: '🍮', name: 'Pudding', price: 4 },
  { id: 'pie', kind: 'treat', emoji: '🥧', name: 'Pie', price: 5 },
  { id: 'popcorn', kind: 'treat', emoji: '🍿', name: 'Popcorn', price: 3 },
  { id: 'pretzel', kind: 'treat', emoji: '🥨', name: 'Pretzel', price: 3 },
  { id: 'waffle', kind: 'treat', emoji: '🧇', name: 'Waffle', price: 4 },
  { id: 'pancakes', kind: 'treat', emoji: '🥞', name: 'Pancakes', price: 5 },
  { id: 'honey', kind: 'treat', emoji: '🍯', name: 'Honey', price: 4 },
  { id: 'juice', kind: 'treat', emoji: '🧃', name: 'Juice box', price: 2 },
  { id: 'milk', kind: 'treat', emoji: '🥛', name: 'Milk', price: 2 },
  { id: 'burger', kind: 'treat', emoji: '🍔', name: 'Burger', price: 6 },
  { id: 'taco', kind: 'treat', emoji: '🌮', name: 'Taco', price: 5 },
  { id: 'sushi', kind: 'treat', emoji: '🍣', name: 'Sushi', price: 6 },
];
export const item = (id) => CATALOG.find((c) => c.id === id) || null;

// Growing up goes by days you looked after it, not by time, so a pet never grows up while nobody's watching.
export const STAGES = [
  { id: 'egg', name: 'Egg', from: 0 },
  { id: 'baby', name: 'Baby', from: 1 },
  { id: 'kid', name: 'Kid', from: 3 },
  { id: 'teen', name: 'Big kid', from: 7 },
  { id: 'grown', name: 'Grown-up', from: 14 },
];
export function stageOf(pet) {
  if (!pet || !pet.hatched_at) return STAGES[0];
  let s = STAGES[1];
  for (const x of STAGES) if (x.id !== 'egg' && pet.care_days >= x.from) s = x;
  return s;
}
export function nextStage(pet) {
  const i = STAGES.indexOf(stageOf(pet));
  return STAGES[i + 1] || null;
}

const ms = (t) => (typeof t === 'number' ? t : Date.parse(t));
const iso = (t) => new Date(t).toISOString();
const clamp = (v) => Math.max(0, Math.min(100, v));

// The calendar day for the player (YYYY-MM-DD in their time zone), used for streaks and the daily gift.
export function localDay(t, tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms(t)));
  } catch {
    return new Date(ms(t)).toISOString().slice(0, 10);
  }
}
const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);

// Where the needs are at time `now` (a new object; the input isn't changed).
export function settle(pet, now) {
  const p = { ...pet };
  const t = ms(now), u = ms(p.updated_at);
  if (!p.hatched_at || p.paused_at) { if (t > u) p.updated_at = iso(t); return p; } // an egg or a paused pet doesn't change
  if (t <= u) return p;
  const h = (t - u) / 3600000, r = 100 / HOURS_TO_EMPTY;
  // Awake, energy runs down; when it reaches 0 the pet falls asleep by itself (so being tired never makes it sick).
  const awakeH = p.sleeping ? 0 : Math.min(h, p.energy / r);
  const asleepH = h - awakeH;
  const down = awakeH * r + asleepH * r * SLEEP_SLOW;
  p.food = clamp(p.food - down);
  p.fun = clamp(p.fun - down);
  p.clean = clamp(p.clean - down);
  if (asleepH > 0) { p.energy = clamp((p.sleeping ? p.energy : 0) + (asleepH * 100) / SLEEP_FILL_HOURS); p.sleeping = true; }
  else p.energy = clamp(p.energy - awakeH * r);
  if (!p.sick && Math.min(p.food, p.fun, p.clean) <= 0) { p.sick = true; p.streak = 0; }
  p.updated_at = iso(t);
  return p;
}

// Hours until the first need runs out (and the pet would get a tummy ache), from a settled pet.
export function hoursLeft(p) {
  if (!p.hatched_at || p.sick) return 0;
  if (p.paused_at) return Infinity;
  const r = 100 / HOURS_TO_EMPTY;
  const low = Math.min(p.food, p.fun, p.clean);
  if (p.sleeping) return low / (r * SLEEP_SLOW);
  const awake = p.energy / r; // then it naps, and things go down half as fast
  return low <= awake * r ? low / r : awake + (low - awake * r) / (r * SLEEP_SLOW);
}

export function mood(p) {
  if (!p.hatched_at) return 'egg';
  if (p.sick) return 'sick';
  if (p.sleeping || p.paused_at) return 'sleeping';
  const low = Math.min(p.food, p.fun, p.clean, p.energy);
  if (low < 25) return 'sad';
  if (low < 50) return 'okay';
  return 'happy';
}

export function cleanLook(look) {
  const l = look && typeof look === 'object' ? look : {};
  const c = Number.isInteger(l.color) && l.color >= 0 && l.color < COLORS.length ? l.color : 0;
  return {
    shape: SHAPES.includes(l.shape) ? l.shape : 'blob',
    color: c,
    pattern: PATTERNS.includes(l.pattern) ? l.pattern : 'plain',
    eyes: EYES.includes(l.eyes) ? l.eyes : 'round',
  };
}
export function cleanName(n) {
  const s = String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!s) throw new Error('Give your pet a name!');
  return s;
}

export function createPet(owner, name, look, now, tz) {
  return {
    owner, name: cleanName(name), look: cleanLook(look), hat: '', extra: '', paused_at: null, room: 'home', items: [], coins: START_COINS,
    food: 100, fun: 100, clean: 100, energy: 100, sleeping: false, sick: false, sick_count: 0,
    hatched_at: null, updated_at: iso(ms(now)), created_at: iso(ms(now)), tz: tz || 'UTC',
    care_days: 0, streak: 0, best_streak: 0, last_care_day: null, gift_day: null, play_day: null, play_coins: 0, hearts_got: 0,
  };
}

// A visit that looks after the pet: counts the day for growing up and for the streak.
// Missing one day doesn't break a streak (it resets when the pet gets a tummy ache, or after 2 missed days). Paused days don't count.
function care(p, day) {
  if (p.sick || !p.hatched_at) return;
  if (!p.last_care_day) { p.care_days = 1; p.streak = 1; }
  else if (day > p.last_care_day) {
    p.care_days += 1;
    p.streak = dayNum(day) - dayNum(p.last_care_day) <= 2 && p.streak > 0 ? p.streak + 1 : 1;
  } else if (p.streak === 0) p.streak = 1;
  if (!(day < p.last_care_day)) p.last_care_day = day;
  p.best_streak = Math.max(p.best_streak, p.streak);
}

const say = (m) => { const e = new Error(m); e.friendly = true; return e; };

// Do one thing to the pet. Returns { pet, result } or throws an Error with a kid-friendly message.
// `rand` is only used by the daily gift.
export function act(pet, action, arg, now, tz, rand = Math.random) {
  const p = settle(pet, now);
  const day = localDay(now, tz);
  p.tz = tz || p.tz;
  const result = {};
  const awake = () => { if (p.sleeping) throw say('Shh! I’m sleeping. Wake me up first. 😴'); };
  const notSick = () => { if (p.sick) throw say('I have a tummy ache… 🤒 I need medicine first! 💊'); };
  const hatched = () => { if (!p.hatched_at) throw say('Hatch the egg first! 🥚'); };
  if (p.paused_at && !['unpause', 'buy', 'wear', 'unwear', 'room', 'style', 'rename'].includes(action)) {
    throw say('Your pet is paused. ⏸️ Tap ▶️ to come back first!');
  }
  switch (action) {
    case 'hatch':
      if (p.hatched_at) throw say('Already hatched!');
      p.hatched_at = iso(ms(now)); p.updated_at = iso(ms(now));
      care(p, day); break;
    case 'feed': {
      hatched(); notSick(); awake();
      if (!arg || arg === 'meal') {
        if (p.food >= 98) throw say('I’m full! 😋');
        p.food = 100;
      } else {
        const it = item(arg);
        if (!it || it.kind !== 'treat') throw say('That isn’t a treat.');
        if (p.coins < it.price) throw say(`You need ${it.price} 🪙 for that.`);
        p.coins -= it.price;
        p.food = clamp(p.food + TREAT_FOOD);
        p.fun = clamp(p.fun + TREAT_FUN);
      }
      care(p, day); break;
    }
    case 'play': {
      hatched(); notSick(); awake();
      if (p.play_day !== day) { p.play_day = day; p.play_coins = 0; }
      const n = /^\d{1,4}$/.test(String(arg ?? '')) ? Number(arg) : 0;
      const got = Math.max(0, Math.min(n, PLAY_COINS_PER_GAME, PLAY_COINS_PER_DAY - p.play_coins));
      p.coins += got; p.play_coins += got; result.coins = got;
      p.fun = 100; // one game fills fun all the way
      care(p, day); break;
    }
    case 'pet':
      hatched();
      if (!p.sick) p.fun = clamp(p.fun + PET_FUN);
      care(p, day); break;
    case 'clean':
      hatched(); notSick();
      p.clean = 100;
      care(p, day); break;
    case 'sleep':
      hatched(); notSick();
      if (p.sleeping) throw say('Already asleep. 💤');
      p.sleeping = true;
      care(p, day); break;
    case 'wake':
      hatched();
      if (!p.sleeping) throw say('I’m already awake!');
      p.sleeping = false;
      care(p, day); break;
    case 'medicine':
      hatched();
      if (!p.sick) throw say('I feel great! No medicine needed. 😊');
      p.sick = false; p.sick_count += 1;
      p.food = 100; p.fun = 100; p.clean = 100; p.energy = 100;
      care(p, day); break;
    case 'gift': {
      hatched();
      if (p.gift_day === day) throw say('You already opened today’s present. Come back tomorrow! 🎁');
      p.gift_day = day;
      const coins = GIFT_MIN + Math.floor(rand() * (GIFT_MAX - GIFT_MIN + 1));
      p.coins += coins; result.coins = coins;
      if (rand() < GIFT_ITEM_CHANCE) {
        const can = CATALOG.filter((c) => (c.kind === 'hat' || c.kind === 'extra') && c.price <= GIFT_ITEM_MAX_PRICE && !p.items.includes(c.id));
        if (can.length) { const c = can[Math.floor(rand() * can.length)]; p.items = [...p.items, c.id]; result.item = c.id; }
      }
      care(p, day); break;
    }
    case 'buy': {
      const it = item(arg);
      if (!it || it.kind === 'treat') throw say('That isn’t in the shop.');
      if (p.items.includes(it.id)) throw say('You already have that!');
      if (p.coins < it.price) throw say(`You need ${it.price} 🪙 for that.`);
      p.coins -= it.price; p.items = [...p.items, it.id];
      break;
    }
    case 'wear': { // a hat goes on the head, an extra (glasses, scarf…) on the face or neck; '' takes the hat off
      if (!arg) { p.hat = ''; break; }
      if (!p.items.includes(arg)) throw say('Buy it in the shop first.');
      const k = item(arg)?.kind;
      if (k === 'hat') p.hat = arg; else if (k === 'extra') p.extra = arg; else throw say('You can’t wear that.');
      break;
    }
    case 'unwear':
      if (arg === 'extra') p.extra = ''; else p.hat = '';
      break;
    case 'pause': // going away: everything stays just as it is until you come back
      hatched(); notSick();
      if (p.paused_at) throw say('Already paused. ⏸️');
      p.paused_at = iso(ms(now));
      care(p, day); break;
    case 'unpause': {
      if (!p.paused_at) throw say('Not paused! ▶️');
      // the days away don't count against the streak
      const away = dayNum(day) - dayNum(localDay(p.paused_at, tz)) - 1;
      if (away > 0 && p.last_care_day) p.last_care_day = new Date((dayNum(p.last_care_day) + away) * 86400000).toISOString().slice(0, 10);
      p.paused_at = null; p.updated_at = iso(ms(now));
      care(p, day); break;
    }
    case 'room':
      if (arg && arg !== 'home' && !p.items.includes(arg)) throw say('Buy it in the shop first.');
      if (arg && arg !== 'home' && item(arg)?.kind !== 'room') throw say('That isn’t a room.');
      p.room = arg || 'home'; break;
    case 'style': {
      let l; try { l = typeof arg === 'string' ? JSON.parse(arg) : arg; } catch { l = null; }
      p.look = cleanLook(l); break;
    }
    case 'rename':
      p.name = cleanName(arg); break;
    default:
      throw say('Unknown action.');
  }
  return { pet: p, result };
}
