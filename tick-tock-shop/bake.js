// 🧁 Order Up Bakery: the bakery's rules, with no page code (test/bake.test.mjs). Two modes share coins and upgrades but
// keep their own levels: 'kid' (Little Shopkeeper: slower customers, fewer toppings, a learning game after each level) and
// 'pro' (Head Baker: just the bakery, harder as it goes). Times are seconds, money is shop coins (🪙).
// Saves hold the keys below by name, so never rename a key in BASES, TOPS, DRINKS or UPGRADES; add new ones at the end.
export const NAME = 'Order Up Bakery', MODES = { kid: ['🧒', 'Little Shopkeeper'], pro: ['👩‍🍳', 'Head Baker'] };
// [key, emoji, name, seconds to bake, price, first level]
export const BASES = [['cupcake', '🧁', 'cupcake', 4, 8, 1], ['cookie', '🍪', 'cookie', 3, 6, 1], ['donut', '🍩', 'donut', 4, 8, 2], ['croissant', '🥐', 'croissant', 5, 10, 4], ['cake', '🍰', 'cake', 6, 12, 7], ['pie', '🥧', 'pie', 6, 12, 11], ['pancakes', '🥞', 'pancakes', 5, 11, 15]];
// [key, emoji, name, first level]: each topping adds TOP_PRICE
export const TOPS = [['choc', '🍫', 'chocolate', 1], ['straw', '🍓', 'strawberry', 2], ['sprinkles', '🌈', 'sprinkles', 3], ['cherry', '🍒', 'cherry', 5], ['coconut', '🥥', 'coconut', 9], ['banana', '🍌', 'banana', 13]];
export const TOP_PRICE = 3;
// [key, emoji, name, seconds to pour, price, first level]: poured at the drink machine, no toppings
export const DRINKS = [['cocoa', '☕', 'hot cocoa', 3, 5, 6], ['milk', '🥛', 'milk', 2.5, 4, 8], ['juice', '🧃', 'juice', 3, 5, 12]];
// [key, emoji, name, what it does, prices]: the level you own is how many you've bought
export const UPGRADES = [
  ['ovens', '🔥', 'Another oven', 'Bake one more thing at a time.', [80, 220, 500]],
  ['bake', '⏱️', 'Faster ovens', 'Everything bakes faster.', [50, 110, 220, 420, 800]],
  ['plates', '🍽️', 'More plates', 'Room for one more treat on the counter.', [40, 100, 220, 450]],
  ['drink', '☕', 'Drink machine', 'Pours faster. Level 2 adds a second machine.', [60, 140, 300, 600]],
  ['chairs', '🛋️', 'Comfy chairs', 'Customers wait longer before they leave.', [60, 130, 260, 520, 1000]],
  ['tips', '🫙', 'Tip jar', 'Happy customers leave bigger tips.', [50, 120, 250, 500, 1000]],
];
export const FACES = ['🧑', '👩', '👨', '👧', '👦', '👵', '👴', '🧔', '👱‍♀️', '👩‍🦰', '👨‍🦱', '🧑‍🦳', '🐻', '🐰', '🦊', '🐼', '🐸', '🐨', '🐷', '🐵', '🦁', '🐯', '🐮', '🐹'];
const B = Object.fromEntries(BASES.map((x) => [x[0], x])), T = Object.fromEntries(TOPS.map((x) => [x[0], x])), D = Object.fromEntries(DRINKS.map((x) => [x[0], x]));
export const isDrink = (k) => !!D[k];
export const emoji = (k) => (B[k] || T[k] || D[k])[1], label = (k) => (B[k] || T[k] || D[k])[2];
export const itemPrice = (it) => (D[it.b] ? D[it.b][4] : B[it.b][4] + it.t.length * TOP_PRICE);
export const same = (a, b) => a.b === b.b && a.t.length === b.t.length && a.t.every((x) => b.t.includes(x));
export const owned = (up, k) => Math.min(UPGRADES.find((u) => u[0] === k)[4].length, up?.[k] || 0);
export const upCost = (up) => UPGRADES.reduce((s, [k, , , , p]) => s + p.slice(0, owned(up, k)).reduce((a, b) => a + b, 0), 0);

// 🎁 one upgrade a day is a level higher for free (the same for everyone that day)
export const dayKey = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
export function freeToday(day = dayKey()) { let h = 7; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0; return UPGRADES[h % UPGRADES.length][0]; }
export const dailyCoins = (best) => Math.min(100, 40 + 2 * best);
// what the kitchen can do with these upgrades (plus today's free one)
export function kitchen(up, kid, day) {
  const f = freeToday(day), lv = (k) => { const max = UPGRADES.find((u) => u[0] === k)[4].length; return Math.min(max, owned(up, k) + (k === f ? 1 : 0)); };
  return { ovens: 1 + lv('ovens'), bake: .86 ** lv('bake') * (kid ? .8 : 1), plates: 2 + lv('plates'), drinks: lv('drink') >= 2 ? 2 : 1, pour: .85 ** lv('drink'), wait: 1 + .1 * lv('chairs'), tips: 1 + .15 * lv('tips'), free: f };
}

// ── a level: who comes, when, and what they want. r is a random-number function (Math.random, or a seeded one in tests)
export let KG = 5, PG = 3, KW = 28, PW = 14; export const tune = (o) => ({ KG, PG, KW, PW } = { KG, PG, KW, PW, ...o });
export function plan(lv, kid, r = Math.random) {
  const one = (a) => a[Math.floor(r() * a.length)], bases = BASES.filter((x) => x[5] <= lv), tops = TOPS.filter((x) => x[3] <= (kid ? Math.ceil(lv * .8) : lv)), drinks = DRINKS.filter((x) => x[5] <= lv);
  const maxTop = kid ? (lv < 4 ? 1 : lv < 10 ? 2 : 3) : (lv < 3 ? 1 : lv < 7 ? 2 : 3), n = kid ? Math.min(20, 4 + Math.floor(lv / 2)) : Math.min(26, 5 + Math.floor(lv * .6));
  const seats = kid ? (lv < 5 ? 2 : lv < 12 ? 3 : 4) : (lv < 3 ? 2 : lv < 8 ? 3 : 4), gap = kid ? Math.max(KG, 13 - lv * .25) : Math.max(PG, 10 - lv * .25), drinkOdds = drinks.length ? Math.min(.6, .2 + (lv - 6) * .03) : 0;
  const people = []; let t = 1, total = 0;
  for (let i = 0; i < n; i++) {
    const [b] = one(bases), k = Math.min(maxTop, Math.floor(r() * (maxTop + 1.4))), pool = [...tops], tt = [];
    for (let j = 0; j < k && pool.length; j++) tt.push(pool.splice(Math.floor(r() * pool.length), 1)[0][0]);
    const order = [{ b, t: tt }]; if (r() < drinkOdds) order.push({ b: one(drinks)[0], t: [] });
    const wait = (kid ? Math.max(KW, 60 - lv * .8) : Math.max(PW, 36 - lv * .7)) + tt.length * 3 + (order.length - 1) * 4;
    people.push({ at: t, order, wait, face: one(FACES) }); total += order.reduce((s, it) => s + itemPrice(it), 0); t += gap * (.7 + r() * .6);
  }
  const g = kid ? [.5, .8, 1.05] : [.65, .95, 1.25];
  return { lv, kid, seats, people, total, goal: g.map((x) => Math.round(total * x)) };
}
export const stars = (p, coins) => p.goal.filter((g) => coins >= g).length;
// what a customer pays for a whole order: its price and a tip for being quick (left = share of their patience left, 0–1)
export const pay = (order, left, k) => { const p = order.reduce((s, it) => s + itemPrice(it), 0); return p + Math.round(p * .5 * Math.max(0, Math.min(1, left)) * k.tips); };

// ── saves (kept inside the old Tick Tock Shop save; engine.js merges them): lv.kid / lv.pro is the next level to play,
// st['k3'] the stars won on level 3 of kids mode, up the upgrades owned, lq the last kids level whose learning game is done,
// daily the last day the daily coins were collected
export const bakeEmpty = () => ({ lv: { kid: 1, pro: 1 }, st: {}, up: {}, lq: 0, daily: '' });
export function bakeMerge(o, x) {
  const n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0));
  for (const m of ['kid', 'pro']) o.lv[m] = Math.max(o.lv[m], n(x.lv?.[m], 1e5) || 1);
  for (const [k, v] of Object.entries(x.st || {})) if (/^[kp]\d{1,5}$/.test(k)) o.st[k] = Math.max(o.st[k] || 0, n(v, 3));
  for (const [k] of UPGRADES) if (x.up?.[k]) o.up[k] = Math.max(o.up[k] || 0, owned(x.up, k));
  o.lq = Math.max(o.lq, n(x.lq, 1e5)); if (typeof x.daily === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.daily) && x.daily > o.daily) o.daily = x.daily;
  return o;
}
