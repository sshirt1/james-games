// 🕰️ The clock and money questions (the learning games of Order Up Bakery, once Tick Tock Shop) and the save, with no page code (test/engine.test.mjs).
// The bakery's own rules are in bake.js; its fields live in the same save (bakeEmpty / bakeMerge).
import { bakeEmpty, bakeMerge, upCost } from './bake.js';
// Times are minutes after 12:00
// (0–719); money is cents. Progress: { clock: level, money: level, t: when those last changed, best: best day, earned: shop coins ever earned, own: { <thing>: 1 }, days, log and done: see record() }.
export const CLOCK = ['Hours', 'Half hours', 'Quarter hours', '5 minutes', 'Later and earlier', 'Every minute', 'How long was it?', 'Tricky times'];
export const MONEY = ['Pennies and nickels', 'Dimes too', 'All the coins', 'Change from $1', 'Dollars and coins', 'Change from $10', 'Two things at once', 'Change from $20'];
export const TOP = 7;
export const COINS = { 1: 'penny', 5: 'nickel', 10: 'dime', 25: 'quarter', 100: '$1', 500: '$5', 1000: '$10' };
export const THINGS = [['🪴', 'Plant', 20], ['🎈', 'Balloon', 25], ['🧸', 'Teddy', 35], ['🖼️', 'Picture', 45], ['🍭', 'Candy jar', 55], ['🐟', 'Fish', 65], ['💡', 'Lamp', 75], ['🎏', 'Streamer', 85], ['📻', 'Radio', 100], ['🐈', 'Shop cat', 120], ['🪁', 'Kite', 130], ['🛹', 'Skateboard', 140], ['🎡', 'Mini wheel', 160], ['🦜', 'Parrot', 180], ['🚂', 'Toy train', 200], ['🎹', 'Piano', 220], ['⛲', 'Fountain', 240], ['🌈', 'Rainbow', 260], ['🤖', 'Robot helper', 300], ['🏰', 'Toy castle', 330], ['🦕', 'Dino', 360], ['🎠', 'Carousel', 400], ['🚀', 'Rocket', 450], ['👑', 'Golden crown', 500],
  ['🌻', 'Sunflower', 120], ['🌷', 'Tulips', 130], ['🐝', 'Beehive', 145], ['🍄', 'Mushroom', 160], ['🦋', 'Butterflies', 175], ['🐢', 'Turtle', 190], ['🐇', 'Bunny', 205], ['🌳', 'Shade tree', 220], ['🪺', 'Bird nest', 235], ['🦔', 'Hedgehog', 250], ['🍓', 'Strawberries', 265], ['🦚', 'Peacock', 300],
  ['🥐', 'Bakery', 220], ['🍩', 'Donut stand', 235], ['🧇', 'Waffle maker', 250], ['🍦', 'Ice cream bar', 270], ['🎂', 'Cake tower', 290], ['🍕', 'Pizza oven', 310], ['🫖', 'Tea corner', 330], ['🍿', 'Popcorn cart', 350], ['🥤', 'Smoothies', 370], ['🍫', 'Chocolate wall', 390], ['🍯', 'Honey pot', 410], ['🧑‍🍳', 'Chef', 450],
  ['🎨', 'Art corner', 330], ['🥁', 'Drum kit', 350], ['🎸', 'Guitar', 370], ['🔭', 'Telescope', 390], ['🎳', 'Bowling', 410], ['🏓', 'Ping-pong', 430], ['🎯', 'Target game', 450], ['🧪', 'Science lab', 470], ['🎭', 'Puppet show', 490], ['📚', 'Library', 510], ['🎬', 'Movie screen', 540], ['🎢', 'Coaster', 600],
  ['🚁', 'Helicopter', 480], ['⛵', 'Sailboat', 500], ['🏝️', 'Island', 530], ['🗿', 'Stone head', 560], ['🐬', 'Dolphins', 590], ['🐘', 'Elephant', 620], ['🦒', 'Giraffe', 650], ['🎆', 'Fireworks', 680], ['🛸', 'Flying saucer', 720], ['🪐', 'Planet', 760], ['🐉', 'Dragon', 850], ['🌟', 'Shooting star', 1000]];
export const ROOMS = ['Front window', 'Toy room', 'Garden', 'Café', 'Fun floor', 'Rooftop'];   // 12 things each, in order (never reorder THINGS)
export const roomOf = (i) => Math.floor(i / 12);
export const GOODS = [['🍎', 'apple'], ['🍪', 'cookie'], ['🥨', 'pretzel'], ['🖍️', 'crayon'], ['🎈', 'balloon'], ['🧃', 'juice'], ['🥕', 'carrot'], ['🧁', 'cupcake'], ['📓', 'notebook'], ['🪀', 'yo-yo'], ['🍋', 'lemonade'], ['🧩', 'puzzle']];
export const GUESTS = ['🐰', '🐻', '🦊', '🐼', '🐸', '🐨', '🦉', '🐷', '🐧', '🦁', '🐵', '🦄', '🐯', '🐮', '🐹', '🦝', '🐙', '🦖', '🐺', '🦩', '🤖', '👽', '🧙', '🐲'];
const JOBS = [['The cookies', '🍪'], ['Soccer practice', '⚽'], ['The movie', '🍿'], ['My nap', '😴'], ['The bus ride', '🚌'], ['The bread', '🍞']];
export const say = (t) => { t = ((t % 720) + 720) % 720; return `${Math.floor(t / 60) || 12}:${String(t % 60).padStart(2, '0')}`; };
export const usd = (c) => (c < 100 ? `${c}¢` : `$${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`);
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1)), one = (r, a) => a[Math.floor(r() * a.length)];
const mix = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const STEP = [60, 30, 15, 5, 5, 1, 1, 1];
export const span = (m) => { const h = Math.floor(m / 60), n = m % 60; return [h && `${h} hour${h > 1 ? 's' : ''}`, n && `${n} minute${n > 1 ? 's' : ''}`].filter(Boolean).join(' and '); };
export function time(lv, r) { const s = STEP[lv]; let t; do t = int(r, 0, 720 / s - 1) * s; while (lv > 0 && t % 60 === 0 && r() < .8); return t; }
// wrong choices a child might really pick: the hands mixed up, an hour off, the minutes off
function timeOptions(t, lv, r) { const h = Math.floor(t / 60), m = t % 60, swap = (Math.round(m / 5) % 12) * 60 + ((h % 12) * 5) % 60, s = Math.max(5, STEP[lv]), c = mix([(t + 60) % 720, (t + 660) % 720, (t + s) % 720, (t + 720 - s) % 720], r), set = new Set([t]); if (swap % (lv >= 3 ? 1 : 5) === 0 && lv > 0) set.add(swap); for (const x of c) if (set.size < 4) set.add(x); for (let i = 2; set.size < 4; i++) set.add((t + i * 60) % 720); return mix([...set], r); }
export function change(c, kinds = [1000, 500, 100, 25, 10, 5, 1]) { const out = []; for (const v of kinds) while (c >= v) { out.push(v); c -= v; } return out; }
export function handful(lv, r) {
  const kinds = lv === 0 ? [1, 5] : lv === 1 ? [1, 5, 10] : lv < 4 ? [1, 5, 10, 25] : [1, 5, 10, 25, 100, ...(lv > 4 ? [500] : [])], n = int(r, 3, 4 + Math.min(4, lv)), out = []; for (let i = 0; i < n; i++) out.push(one(r, kinds)); return out.sort((a, b) => b - a);
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
function price(lv, r) { return lv === 0 ? int(r, 3, 19) : lv === 1 ? int(r, 11, 49) : lv === 2 ? int(r, 26, 98) : lv === 3 ? int(r, 5, 19) * 5 : lv === 4 ? int(r, 21, 98) * 5 : lv === 7 ? int(r, 251, 1890) : int(r, 11, 98) * 5; }
export function question(topic, lv, r = Math.random) {
  if (topic === 'clock') {
    const k = lv === 6 ? one(r, ['between', 'between', 'later', 'earlier']) : lv === 7 ? one(r, ['between', 'later', 'earlier', 'set']) : lv >= 4 ? one(r, ['read', 'set', 'later', 'later', 'earlier']) : one(r, ['read', 'set']), gap = k === 'later' || k === 'earlier' || k === 'between', t = time(gap && lv < 7 ? 3 : lv, r);
    if (k === 'between') { const d = lv === 7 ? int(r, 21, 200) : int(r, 3, 36) * 5, j = one(r, JOBS), s = lv === 7 ? 10 : 15, set = new Set([d]); for (const x of mix([d + s, d - s, d + 60, d - 60, d + 5, d - 5], r)) if (set.size < 4 && x > 0) set.add(x); return { topic, kind: k, t, t2: (t + d) % 720, ans: d, opts: mix([...set], r), text: `${j[1]} ${j[0]} went from the first clock to the second. <b>How long</b> was that?` }; }
    if (k === 'read') return { topic, kind: k, t, opts: timeOptions(t, lv, r), ans: t, text: 'What time is it?' };
    if (k === 'set') { let s; do s = time(lv, r); while (s === t); return { topic, kind: k, t: s, ans: t, step: STEP[lv], text: `Please set the clock to <b>${say(t)}</b>!` }; }
    const d = lv === 7 ? int(r, 13, 170) : lv >= 5 ? int(r, 3, 24) * 5 : one(r, [10, 15, 20, 30, 45, 60]), dt = span(d), j = one(r, JOBS), a = (t + (k === 'later' ? d : 720 - d)) % 720;
    return { topic, kind: k, t, ans: a, opts: timeOptions(a, lv === 7 ? 5 : 3, r), text: k === 'later' ? `${j[1]} ${j[0]} will take <b>${dt}</b>. When will it be done?` : `${j[1]} ${j[0]} took <b>${dt}</b> and is done now. When did it start?` };
  }
  if (lv === 6) {   // add two prices, then pay or give change
    const [a, b] = mix(GOODS, r), p1 = int(r, 6, 60) * 5, p2 = int(r, 6, 60) * 5, tot = p1 + p2, kinds = [500, 100, 25, 10, 5], buy = `${a[0]} The ${a[1]} is <b>${usd(p1)}</b> and ${b[0]} the ${b[1]} is <b>${usd(p2)}</b>.`;
    if (r() < .5) return { topic, kind: 'pay', ans: tot, kinds, text: `${buy} Can you help me pay for both?` };
    return { topic, kind: 'change', price: tot, paid: 1000, ans: 1000 - tot, kinds, text: `${buy} I gave you <b>$10.00</b>. What’s my change?` };
  }
  const k = lv === 7 ? 'change' : lv === 3 || lv === 5 ? one(r, ['change', 'change', 'pay']) : one(r, ['count', 'pay']), g = one(r, GOODS);
  if (k === 'count') { const c = handful(lv, r), a = sum(c), set = new Set([a]); for (const d of mix([1, 5, 10, -5, -1, 4, 15, -10], r)) if (set.size < 4 && a + d > 0) set.add(a + d); return { topic, kind: k, coins: c, ans: a, opts: mix([...set], r), text: 'How much money do I have?' }; }
  const p = price(lv, r), kinds = lv === 0 ? [5, 1] : lv === 1 ? [10, 5, 1] : lv < 4 ? [25, 10, 5, 1] : lv === 7 ? [1000, 500, 100, 25, 10, 5, 1] : [500, 100, 25, 10, 5, 1].filter((x) => lv > 4 || x < 500);
  if (k === 'pay') return { topic, kind: k, good: g, ans: p, kinds, text: `${g[0]} This ${g[1]} costs <b>${usd(p)}</b>. Can you help me pay?` };
  const paid = lv === 7 ? 2000 : lv === 3 ? 100 : p < 500 && r() < .5 ? 500 : 1000; return { topic, kind: k, good: g, price: p, paid, ans: paid - p, kinds, text: `${g[0]} My ${g[1]} costs <b>${usd(p)}</b>. I gave you <b>${usd(paid)}</b>. What’s my change?` };
}
// ── how it's going. d.log holds the last 10 answers at each level: [right first time (1 or 0), seconds]. A level is
// 🥇 2: right and quick (4 in a row, or 8 of the last 10)   🥈 1: right but still slow (9 of the last 10)
export const QUICK = { read: 12, set: 20, later: 25, earlier: 28, between: 30, count: 20, pay: 25, change: 35 };   // seconds
export function record(d, q, ok, secs, now) {
  const lv = d[q.topic], k = q.topic + lv, L = (d.log[k] ||= { r: [], t: 0 }); secs = Math.min(99, Math.max(1, Math.round(secs)));
  L.r = [...L.r, [ok ? 1 : 0, secs, secs <= QUICK[q.kind] ? 1 : 0]].slice(-10); L.t = now; d.t = now;
  const R = L.r, right = R.filter((x) => x[0]).length, quick = R.filter((x) => x[0] && x[2]).length, last = R.slice(-4);
  const medal = (last.length === 4 && last.every((x) => x[0] && x[2])) || (R.length >= 10 && quick >= 8) ? 2 : R.length >= 10 && right >= 9 ? 1 : 0, was = d.done[k] || 0;
  if (medal > was) d.done[k] = medal;
  if (medal && lv < TOP) { d[q.topic] = lv + 1; return { up: true, medal: medal > was ? medal : 0 }; }
  if (!ok && lv > 0 && R.length > 1 && !R.at(-2)[0]) { d[q.topic] = lv - 1; L.r = []; return { down: true }; }
  return { medal: medal > was ? medal : 0 };
}
export const medals = (d, topic) => Array.from({ length: TOP + 1 }, (_, i) => d.done[topic + i] || 0);
export const finished = (d, topic) => { const m = medals(d, topic); return m.every(Boolean) ? (m.every((x) => x === 2) ? 2 : 1) : 0; };
export const summary = (d, topic, lv) => { const R = d.log[topic + lv]?.r || []; return R.length ? { n: R.length, right: Math.round(R.filter((x) => x[0]).length / R.length * 100), secs: Math.round(R.reduce((a, x) => a + x[1], 0) / R.length) } : null; };
export const spent = (d) => THINGS.reduce((t, [, , p], i) => t + (d.own[i] ? p : 0), 0);
export const purse = (d) => Math.max(0, d.earned - spent(d) - upCost(d.up));   // decorations bought in Tick Tock Shop still count as spent
export const guests = (d) => GUESTS.slice(0, Math.min(GUESTS.length, 4 + Math.floor(Object.keys(d.own).length / 3)));
export const empty = () => ({ clock: 0, money: 0, t: 0, best: 0, earned: 0, own: {}, days: 0, log: {}, done: {}, ...bakeEmpty() });
export function merge(a, b) { const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)); for (const x of [a, b]) { if (!x) continue; for (const k of Object.keys(x.own || {})) if (THINGS[k]) o.own[k] = 1; for (const k of ['earned', 'best', 'days']) o[k] = Math.max(o[k], n(x[k], 1e7)); for (const [k, v] of Object.entries(x.done || {})) if (/^(clock|money)[0-7]$/.test(k)) o.done[k] = Math.max(o.done[k] || 0, n(v, 2)); for (const [k, v] of Object.entries(x.log || {})) if (/^(clock|money)[0-7]$/.test(k) && Array.isArray(v?.r) && (!o.log[k] || (+v.t || 0) >= o.log[k].t)) o.log[k] = { r: v.r.filter(Array.isArray).slice(-10).map((y) => [n(y[0], 1), n(y[1], 99), n(y[2], 1)]), t: +v.t || 0 }; if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.clock = n(x.clock, TOP); o.money = n(x.money, TOP); } bakeMerge(o, x); } return o; }
