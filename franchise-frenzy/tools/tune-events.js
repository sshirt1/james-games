// Makes ../challenges.js: the prices and the 12 challenges of each event, for every number of money makers (4 to 8).
//   node franchise-frenzy/tools/tune-events.js          writes it, then plays it with different teams and players
//   node franchise-frenzy/tools/tune-events.js check    only plays what's there
// Events are sized to the player's team when they start (sizeFor() in engine.js), so they're made with a bot that has no
// athletes: the team a player starts with hardly counts. The challenges are things the bot has just managed at each moment.
const fs = require('fs'), path = require('path');
const FF = require('../engine.js');
const DATA = require('../levels.js');
const H = 3600, LEN = FF.EVENT_LENGTH / 1000, OUT = path.join(__dirname, '..', 'challenges.js');
// When the bot finishes each challenge, in hours: a few in the first play, the last one near the end of the 84.
const AT = [0.4, 1.1, 4, 14, 20, 26, 37, 44, 51, 58, 63, 69];
// The kinds of challenge in each event, so they don't all play the same (what can't be made at that moment becomes 'level').
const LISTS = {
  allstar:  ['open', 'level', 'stars', 'coach', 'hype', 'open', 'stars', 'coach', 'level', 'haul', 'level', 'stars'],
  playoffs: ['open', 'coach', 'level', 'haul', 'open', 'stars', 'hype', 'level', 'coach', 'level', 'stars', 'haul'],
  worldcup: ['open', 'level', 'coach', 'hype', 'open', 'level', 'haul', 'stars', 'coach', 'level', 'stars', 'earn'],
  winter:   ['open', 'coach', 'level', 'stars', 'level', 'coach', 'hype', 'open', 'haul', 'stars', 'level', 'earn'],
  rivalry:  ['open', 'stars', 'hype', 'level', 'coach', 'haul', 'open', 'level', 'stars', 'haul', 'level', 'earn'],
};
// How long after a money maker opens its coach comes, as a share of the time to the next one: soon, so somebody who
// only looks in a few times a day keeps up (without a coach it only earns while you tap).
const COACH = 0.12, HALF = 6;
const niceDown = (n) => (n < 10 ? (n >= 5 ? 5 : 0) : n < 100 ? Math.floor(n / 5) * 5 : Math.floor(n / 10) * 10);

let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const some = (k, copies) => Object.fromEntries(FF.CARDS.filter((c, i) => !c.set && !c.special && !c.hof && i % k === 0).map((c) => [c.id, copies]));
// Players: when they look at the game, in seconds from the event's start (which is 18:00 or 6:00 where the owner lives).
function sessions(kind, startHour = 18) {
  const out = [], first = { keen: 75, steady: 40, daily: 20, light: 8 }[kind], len = { keen: 120, steady: 150, daily: 240, light: 180 }[kind];
  const hours = { keen: Array.from({ length: 31 }, (_, i) => 7.5 + i / 2), steady: [7.5, 9, 10.5, 12, 13.5, 15, 16.5, 18, 19.5, 21, 22.5], daily: [8, 12, 15.5, 18, 20, 22], light: [8, 21] }[kind];
  out.push([0, first * 60]);
  for (let d = 0; d < 5; d++) for (const h of hours) { const a = (d * 24 + h - startHour) * H; if (a > first * 60 && a < LEN) out.push([a, Math.min(LEN, a + len)]); }
  return out;
}
// Play an event. on(time, S) is called after every step; return true to stop.
function play(S, ses, on, { until = LEN, warps = 0, boxes = false } = {}) {
  const B = S.event.board, t0 = S.last; let t = 0, prev = 0, stop = false;
  const now = () => t0 + t * 1000, n = B.stations.length;
  const step = (dt) => { t += dt; FF.advance(S, dt * 1000, now()); if (on && on(t, S)) stop = true; };
  const tapAll = () => { for (let k = 0; k < n; k++) FF.tap(B, k); };
  function shop() {
    for (let g = 0; g < 4000; g++) {
      const m = FF.boardMults(S, B), rate = B.stations.reduce((a, st, k) => a + (st.lv ? FF.bProfit(B, k, st.lv, m) / FF.STATIONS[k].time : 0), 0);
      let did = false;
      for (let k = 0; k < n; k++) if (B.stations[k].lv && !B.stations[k].coach && FF.hire(S, B, k)) did = true;
      const want = S.event.board.goAfter && FF.eventTasks(S.event)[S.event.tier]; // the challenge being worked on comes first
      if (want && want.t === 'level') { const k = want.s, m = want.n - B.stations[k].lv; if (m > 0 && B.stations[k].lv && FF.bCost(B, k, B.stations[k].lv, m) <= B.coins && FF.buy(S, B, k, m)) did = true; }
      if (did) { if (on && on(t, S)) { stop = true; return; } continue; }
      let best = null; const reach = B.coins + rate * 60;
      for (let k = 0; k < n; k++) {
        const lv = B.stations[k].lv, before = lv ? FF.bProfit(B, k, lv, m) : 0;
        for (const x of lv === 0 ? [1] : [1, FF.nextMilestone(lv) - lv]) {
          const c = FF.bCost(B, k, lv, x), score = c * FF.STATIONS[k].time / (FF.bProfit(B, k, lv + x, m) - before);
          if (!isFinite(c) || (c > reach && !(lv === 0 && c <= B.coins * 20))) continue;
          if (!best || score < best.score) best = { k, x, c, score };
        }
      }
      if (!best || B.coins < best.c || !FF.buy(S, B, best.k, best.x)) return;
      if (on && on(t, S)) { stop = true; return; }
    }
  }
  for (const [a, b] of ses) {
    if (stop || a >= until) break;
    const cap = prev + FF.awayCap(S) / 1000;
    while (t < a - 1e-6 && !stop) { const dt = Math.min(600, a - t); if (t + dt <= cap) step(dt); else { t += dt; S.last = now(); if (on && on(t, S)) stop = true; } }
    FF.startHype(S, now());
    if (boxes) { FF.claimFreeBox(S, now()); while (S.boxes.locker || S.boxes.big) FF.openBox(S, S.boxes.big ? 'big' : 'locker', rnd); }
    while (warps > 0 && t > H) { warps--; S.gems += FF.WARP.gems; FF.timeWarp(S, B, now()); shop(); }
    while (t < Math.min(b, until) - 1e-6 && !stop) { tapAll(); shop(); if (!stop) step(5); }
    prev = t;
  }
  while (t < until && !stop && t < prev + FF.awayCap(S) / 1000) step(Math.min(600, until - t));
  return t;
}
function fresh(n, id, { cards = {}, perks = {}, size = true, level = 2 } = {}) {
  const S = FF.newGame(0), slot = Array.from({ length: 5 }, (_, i) => FF.CHALLENGES_FROM + i).find((s) => FF.eventInfo(s).def.id === id), info = FF.eventInfo(slot);
  S.cards = cards; S.perks = perks; S.level = level; S.last = info.startsAt;
  FF.ensureEvent(S, info.startsAt);
  if (!size) S.event.board.size = Array(n).fill(1);
  if (S.event.board.stations.length !== n) throw new Error('wrong size');
  return S;
}
const levelFor = (n) => { let L = 2; while (Math.max(4, FF.stationCount(L - 1)) < n) L++; return L; }; // the level whose events have n money makers

// ── Prices: money makers open across the first 60% of the event, each one's coach some time later (see tune.js) ──
function calibrate(n) {
  const pr = { tier: Array(8).fill(1), coach: Array(8).fill(1), lists: {} }; DATA.challenges[n] = pr;
  for (let k = 1; k < n; k++) pr.tier[k] = Infinity; for (let k = 0; k < n; k++) pr.coach[k] = Infinity;
  const ses = sessions('steady'), snap = (h) => { // the nearest moment the bot is playing
    let best = null; for (const [a, b] of ses) { const x = Math.max(a + 30, Math.min(b - 20, h * H)); if (best == null || Math.abs(x - h * H) < Math.abs(best - h * H)) best = x; } return best; };
  const open = [0]; for (let k = 1; k < n; k++) open[k] = 0.25 + 48 * Math.pow((k - 1) / (n - 2), 1.15);
  const goals = [];
  for (let k = 0; k < n; k++) { if (k) goals.push({ what: 'tier', k, h: open[k] }); goals.push({ what: 'coach', k, h: k < n - 1 ? open[k] + COACH * (open[k + 1] - open[k]) : open[k] + COACH * 9 }); }
  goals.sort((a, b) => a.h - b.h); let last = 0;
  for (const g of goals) {
    const at = Math.max(snap(g.h), last + 15); last = at;
    const by = (x) => { pr[g.what][g.k] = Math.pow(10, x); let when = Infinity;
      play(fresh(n, 'allstar', { size: false, level: levelFor(n) }), ses, (t, S) => { const st = S.event.board.stations[g.k]; if (g.what === 'tier' ? st.lv > 0 : st.coach) { when = t; return true; } return false; }, { until: at + 1 });
      return when <= at; };
    // each new money maker earns on at least 10× the scale of the one before
    let lo = g.what === 'tier' ? Math.max(0, Math.log10(10 * pr.tier[g.k - 1] * FF.STATIONS[g.k - 1].profit / FF.STATIONS[g.k].profit)) : -3, hi = lo + 40;
    if (by(lo)) for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (by(mid)) lo = mid; else hi = mid; }
    else console.log('  too late at the lowest price', n, g.what, g.k);
    pr[g.what][g.k] = +Math.pow(10, lo).toPrecision(3);
  }
  return pr;
}
// ── Challenges: what the bot has just done at each moment ──
function lists(n) {
  // The first half is what somebody who looks in now and then has done, the second half needs a keen player.
  const pr = DATA.challenges[n], done = {}, a = run('steady'), b = run('keen'), log = AT.map((_, i) => (i < HALF ? a : b)[i]), scale = FF.levelScale(levelFor(n) - 1);
  function run(who) { const S = fresh(n, 'allstar', { cards: some(5, 1), level: levelFor(n) }), // (with some athletes, opening its boxes)
     log = [], done_ = done[who] = {};
  play(S, sessions(who), (t) => {
    const B = S.event.board;
    B.stations.forEach((st, k) => { if (st.lv && !done_['open' + k]) done_['open' + k] = t; if (st.coach && !done_['coach' + k]) done_['coach' + k] = t; });
    if (log.length < AT.length && t >= AT[log.length] * H) { log.push({ t, lv: B.stations.map((s) => s.lv), stars: FF.starsOf(B), earned: B.earned, hyped: B.hyped || 0, hypes: B.hypes || 0 });
      const star = FF.eventStar(S.event.slot); if (log.length === 4) S.cards[star] = 1; if (log.length === 8) S.cards[star] = 2; } // (the prizes help too)
    return false;
  }, { boxes: true }); return log; }
  for (const [id, kinds] of Object.entries(LISTS)) {
    const used = new Set(), list = [];
    kinds.forEach((kind, i) => {
      const x = log[i], p = log[i - 1] || { t: 0, lv: Array(n).fill(0), stars: 0, earned: 0, hyped: 0, hypes: 0 };
      let t = null;
      const thing = (what) => { // the latest one done by now that hasn't been asked for, if it's recent enough to be a challenge
        const o = Object.entries(done[i < HALF ? 'steady' : 'keen']).filter(([key, at]) => !list.some((q) => q.s === +key.slice(what.length) && (what === 'open' || q.t === 'coach')) && key.startsWith(what) && at <= x.t && at > (log[i - 2] || { t: 0 }).t && !used.has(key) && +key.slice(what.length) > 0).sort((a, b) => b[1] - a[1])[0];
        if (!o) return null; used.add(o[0]); return { t: what, s: +o[0].slice(what.length) }; };
      if (kind === 'open') t = thing('open') || thing('coach');
      if (kind === 'coach') t = thing('coach') || thing('open');
      if (kind === 'stars' && x.stars > p.stars) t = { t: 'stars', n: x.stars };
      if (kind === 'hype') t = { t: 'hype', n: Math.max(2, Math.floor(x.t / H / 24 * 2.5)) };  // 2 or 3 a day
      if (kind === 'haul' && x.hyped > 1.3 * p.hyped) t = { t: 'haul', n: +(x.hyped / scale).toPrecision(3) };
      if (kind === 'earn' && (list[i - 1] || {}).t !== 'earn') t = { t: 'earn', n: +(x.earned / scale).toPrecision(3) };
      if (!t) { // a money maker to a level it has only just reached: a different one from last time if there is one
        const asked = (q) => Math.max(0, ...list.filter((y) => y.t === 'level' && y.s === q).map((y) => y.n));
        const o = x.lv.map((lv, s) => ({ s, n: niceDown(lv), up: lv / Math.max(1, p.lv[s]) })).filter((c) => c.n >= 5 && c.n > p.lv[c.s] && c.n > asked(c.s));
        const other = o.filter((c) => !list.some((q, j) => q.t === 'level' && q.s === c.s && j >= i - 2)), c = (other.length ? other : o).sort((a, b) => b.up - a.up)[0];
        const was = (list[i - 1] || {}).t;
        if (c) t = { t: 'level', s: c.s, n: c.n };
        else if (was !== 'stars' && x.stars > p.stars) t = { t: 'stars', n: x.stars };
        else t = was !== 'earn' ? { t: 'earn', n: +(x.earned / scale).toPrecision(3) } : { t: 'haul', n: +(x.hyped / scale).toPrecision(3) };
      }
      list.push(t);
    });
    pr.lists[id] = list;
  }
}

if (require.main === module && process.argv[2] !== 'check') {
  DATA.challenges = {};
  for (let n = 4; n <= 8; n++) { calibrate(n); lists(n); for (let k = n; k < 8; k++) DATA.challenges[n].tier[k] = 1; console.log(n, JSON.stringify(DATA.challenges[n].lists.allstar)); }
  fs.writeFileSync(OUT, `// Made by tools/tune-events.js (don't edit by hand): each event's prices and 12 challenges, by its number of money makers.\n(function (r) { const D = ${JSON.stringify(DATA.challenges)};\n if (typeof module === 'object' && module.exports) module.exports = D; else r.FF_CHALLENGES = D; })(typeof window !== 'undefined' ? window : globalThis);\n`);
}
module.exports = { sessions, play, fresh, levelFor };

// ── How far does each kind of player get? ──
if (require.main === module) {
  const teams = { 'no athletes': {}, 'a few': { cards: some(5, 1) }, 'most': { cards: some(1, 3), perks: { money: 1 } }, 'huge': { cards: Object.fromEntries(FF.CARDS.map((c) => [c.id, 21])), perks: { money: 10, coach: 5, hype: 4, away: 6 } } };
  for (let n = 4; n <= 8; n++) for (const [team, o] of Object.entries(teams)) {
    const row = [];
    for (const who of ['keen', 'daily', 'light']) for (const id of who === 'keen' ? Object.keys(LISTS) : ['worldcup', 'winter', 'rivalry']) {
      const S = fresh(n, id, { ...o, cards: { ...o.cards }, level: levelFor(n) }), at = []; S.event.board.goAfter = true;
      play(S, sessions(who), (t) => { for (const x of FF.grantEventTiers(S)) at[x.i] = Math.round(t / H); return false; }, { boxes: true });
      row.push(`${who[0]}:${at.length}${who === 'keen' ? '@' + at[2] + '/' + at[5] + '/' + at[8] + '/' + (at[11] || '-') : ''}`);
    }
    console.log(n, team.padEnd(12), row.join(' '));
  }
}
