// 🕰️ Tick Tock Shop: the questions, the shop and saves, with no page code (test/engine.test.mjs). Times are minutes after 12:00
// (0–719); money is cents. Progress: { clock: level, money: level, t: when those last changed, best: best day, earned: shop coins ever earned, own: { <thing>: 1 }, days }.
export const CLOCK = ['Hours', 'Half hours', 'Quarter hours', '5 minutes', 'Later and earlier', 'Every minute'];
export const MONEY = ['Pennies and nickels', 'Dimes too', 'All the coins', 'Change from $1', 'Dollars and coins', 'Change from $10'];
export const TOP = 5;
export const COINS = { 1: 'penny', 5: 'nickel', 10: 'dime', 25: 'quarter', 100: '$1', 500: '$5' };
export const THINGS = [['🪴', 'Plant', 20], ['🎈', 'Balloon', 25], ['🧸', 'Teddy', 35], ['🖼️', 'Picture', 45], ['🍭', 'Candy jar', 55], ['🐟', 'Fish', 65], ['💡', 'Lamp', 75], ['🎏', 'Streamer', 85], ['📻', 'Radio', 100], ['🐈', 'Shop cat', 120], ['🪁', 'Kite', 130], ['🛹', 'Skateboard', 140], ['🎡', 'Mini wheel', 160], ['🦜', 'Parrot', 180], ['🚂', 'Toy train', 200], ['🎹', 'Piano', 220], ['⛲', 'Fountain', 240], ['🌈', 'Rainbow', 260], ['🤖', 'Robot helper', 300], ['🏰', 'Toy castle', 330], ['🦕', 'Dino', 360], ['🎠', 'Carousel', 400], ['🚀', 'Rocket', 450], ['👑', 'Golden crown', 500]];
export const GOODS = [['🍎', 'apple'], ['🍪', 'cookie'], ['🥨', 'pretzel'], ['🖍️', 'crayon'], ['🎈', 'balloon'], ['🧃', 'juice'], ['🥕', 'carrot'], ['🧁', 'cupcake'], ['📓', 'notebook'], ['🪀', 'yo-yo'], ['🍋', 'lemonade'], ['🧩', 'puzzle']];
export const GUESTS = ['🐰', '🐻', '🦊', '🐼', '🐸', '🐨', '🦉', '🐷', '🐧', '🦁', '🐵', '🦄'];
const JOBS = [['The cookies', '🍪'], ['Soccer practice', '⚽'], ['The movie', '🍿'], ['My nap', '😴'], ['The bus ride', '🚌'], ['The bread', '🍞']];
export const say = (t) => { t = ((t % 720) + 720) % 720; return `${Math.floor(t / 60) || 12}:${String(t % 60).padStart(2, '0')}`; };
export const usd = (c) => (c < 100 ? `${c}¢` : `$${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`);
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1)), one = (r, a) => a[Math.floor(r() * a.length)];
const mix = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const STEP = [60, 30, 15, 5, 5, 1];
export function time(lv, r) { const s = STEP[lv]; let t; do t = int(r, 0, 720 / s - 1) * s; while (lv > 0 && t % 60 === 0 && r() < .8); return t; }
// wrong choices a child might really pick: the hands mixed up, an hour off, the minutes off
function timeOptions(t, lv, r) { const h = Math.floor(t / 60), m = t % 60, swap = (Math.round(m / 5) % 12) * 60 + ((h % 12) * 5) % 60, s = Math.max(5, STEP[lv]), c = mix([(t + 60) % 720, (t + 660) % 720, (t + s) % 720, (t + 720 - s) % 720], r), set = new Set([t]); if (swap % (lv >= 3 ? 1 : 5) === 0 && lv > 0) set.add(swap); for (const x of c) if (set.size < 4) set.add(x); for (let i = 2; set.size < 4; i++) set.add((t + i * 60) % 720); return mix([...set], r); }
export function change(c, kinds = [500, 100, 25, 10, 5, 1]) { const out = []; for (const v of kinds) while (c >= v) { out.push(v); c -= v; } return out; }
export function handful(lv, r) {
  const kinds = lv === 0 ? [1, 5] : lv === 1 ? [1, 5, 10] : lv < 4 ? [1, 5, 10, 25] : [1, 5, 10, 25, 100, ...(lv > 4 ? [500] : [])], n = int(r, 3, 4 + Math.min(4, lv)), out = []; for (let i = 0; i < n; i++) out.push(one(r, kinds)); return out.sort((a, b) => b - a);
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
function price(lv, r) { return lv === 0 ? int(r, 3, 19) : lv === 1 ? int(r, 11, 49) : lv === 2 ? int(r, 26, 98) : lv === 3 ? int(r, 5, 19) * 5 : lv === 4 ? int(r, 21, 98) * 5 : int(r, 11, 98) * 5 ; }
export function question(topic, lv, r = Math.random) {
  if (topic === 'clock') {
    const k = lv >= 4 ? one(r, ['read', 'set', 'later', 'later', 'earlier']) : one(r, ['read', 'set']), t = time(k === 'later' || k === 'earlier' ? 3 : lv, r);
    if (k === 'read') return { topic, kind: k, t, opts: timeOptions(t, lv, r), ans: t, text: 'What time is it?' };
    if (k === 'set') { let s; do s = time(lv, r); while (s === t); return { topic, kind: k, t: s, ans: t, step: STEP[lv], text: `Please set the clock to <b>${say(t)}</b>!` }; }
    const d = lv >= 5 ? int(r, 3, 24) * 5 : one(r, [10, 15, 20, 30, 45, 60]), dt = d < 60 ? `${d} minutes` : d === 60 ? '1 hour' : `1 hour${d % 60 ? ` and ${d % 60} minutes` : ''}`.replace('1 hour', d >= 120 ? '2 hours' : '1 hour'), j = one(r, JOBS), a = (t + (k === 'later' ? d : 720 - d)) % 720;
    return { topic, kind: k, t, ans: a, opts: timeOptions(a, 3, r), text: k === 'later' ? `${j[1]} ${j[0]} will take <b>${dt}</b>. When will it be done?` : `${j[1]} ${j[0]} took <b>${dt}</b> and is done now. When did it start?` };
  }
  const k = lv === 3 || lv === 5 ? one(r, ['change', 'change', 'pay']) : one(r, ['count', 'pay']), g = one(r, GOODS);
  if (k === 'count') { const c = handful(lv, r), a = sum(c), set = new Set([a]); for (const d of mix([1, 5, 10, -5, -1, 4, 15, -10], r)) if (set.size < 4 && a + d > 0) set.add(a + d); return { topic, kind: k, coins: c, ans: a, opts: mix([...set], r), text: 'How much money do I have?' }; }
  const p = price(lv, r), kinds = lv === 0 ? [5, 1] : lv === 1 ? [10, 5, 1] : lv < 4 ? [25, 10, 5, 1] : [500, 100, 25, 10, 5, 1].filter((x) => lv > 4 || x < 500);
  if (k === 'pay') return { topic, kind: k, good: g, ans: p, kinds, text: `${g[0]} This ${g[1]} costs <b>${usd(p)}</b>. Can you help me pay?` };
  const paid = lv === 3 ? 100 : p < 500 && r() < .5 ? 500 : 1000; return { topic, kind: k, good: g, price: p, paid, ans: paid - p, kinds, text: `${g[0]} My ${g[1]} costs <b>${usd(p)}</b>. I gave you <b>${usd(paid)}</b>. What’s my change?` };
}
// three right in a row moves a topic up; two misses in a row moves it down
export function adjust(run, lv, ok) { const n = ok ? Math.max(1, run + 1) : Math.min(-1, run - 1); return n >= 3 && lv < TOP ? [0, lv + 1] : n <= -2 && lv > 0 ? [0, lv - 1] : [n, lv]; }
export const spent = (d) => THINGS.reduce((t, [, , p], i) => t + (d.own[i] ? p : 0), 0);
export const purse = (d) => Math.max(0, d.earned - spent(d));
export const guests = (d) => GUESTS.slice(0, Math.min(GUESTS.length, 4 + Math.floor(Object.keys(d.own).length / 2)));
export const empty = () => ({ clock: 0, money: 0, t: 0, best: 0, earned: 0, own: {}, days: 0 });
export function merge(a, b) { const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)); for (const x of [a, b]) { if (!x) continue; for (const k of Object.keys(x.own || {})) if (THINGS[k]) o.own[k] = 1; for (const k of ['earned', 'best', 'days']) o[k] = Math.max(o[k], n(x[k], 1e7)); if ((+x.t || 0) >= o.t) { o.t = +x.t || 0; o.clock = n(x.clock, TOP); o.money = n(x.money, TOP); } } return o; }
