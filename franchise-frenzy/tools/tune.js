// (Events with challenges, the ones played from Dec 31, 2026 on, are made by tune-events.js.)
// Plays every level with a bot on a daily check-in schedule and writes
// levels.js, so each level's tasks match how far a player gets in the target time.
//   node franchise-frenzy/tools/tune.js        (writes franchise-frenzy/levels.js and prints a table)
const fs = require('fs'), path = require('path');
const FF = require('../engine.js');
const H = 3600;

// Target time (hours of real time) to beat each tuned level. First few in one sitting, then longer and longer.
// Levels past these copy the last 5 with bigger goals (see tasksFor() in engine.js), so the game never ends.
const TARGET = [0.05, 0.1, 0.17, 0.3, 0.45,  2, 4, 6, 9, 12,  16, 18, 20, 22, 24,  28, 30, 32, 34, 36,
  40, 42, 44, 46, 48,  52, 54, 56, 58, 60,  64, 66, 68, 70, 72,  76, 80, 84, 88, 96,
  100, 104, 108, 112, 116,  120, 124, 128, 132, 136,  140, 144, 148, 152, 156,  160, 164, 168, 172, 176];
const EVENT_HOURS = FF.EVENT_LENGTH / 1000 / H;

// The bot plays only the player's awake hours (AWAKE of the day; nights are left out), so its clock has no gaps: after a
// first sitting it looks in for 2 minutes every 20. Coached money makers earn the same whether or not you watch, so this
// mostly means buying things on time; someone who plays less just takes longer. (With nights in it, several openings that
// were due while the bot slept landed in one check-in, and their prices came out the same.)
const AWAKE = 0.65, EVERY = 20 * 60, LOOK = 120;
let sitting = 25 * 60; // how long the first sitting is (quick levels are played in one go)
const checkIns = (t0, end) => { const first = sitting, out = [[t0, t0 + first]]; for (let a = t0 + first + EVERY - LOOK; a < end; a += EVERY) out.push([a, a + LOOK]); return out; };

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const NICE = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];

// Play one board from t0 to t0 + hours with the given prices ({ tier, coach }).
// The bot has no athletes: seasons are sized to the team that plays them (fitFor() in engine.js), so the usual team earns about as much.
// onTick(time, st, earned) is called as it goes; onEvent(time, task) when it opens or coaches one (return true to stop).
// who: { S, tasks }: play it as this player's team instead, going after these tasks (onEvent gets { t: 'task', i } for each).
function playBoard(L, t0, hours, pr, onTick, onEvent, who) {
  const n = FF.stationCount(L);
  const st = Array.from({ length: n }, (_, k) => ({ lv: k === 0 ? 1 : 0, coach: false }));
  let coins = 0, earned = 0, t = t0, hypeUntil = -1, hypeReady = -1;
  const end = t0 + hours * H; let mults = null;
  if (who) { const B = FF.newSeason(who.S, L), b = FF.boardBoosts(who.S, B); mults = {}; for (let k = 0; k < n; k++) mults[FF.STATIONS[k].id] = b.mult[FF.STATIONS[k].id] * b.speed[k] * (B.fit ? B.fit[k] : 1); }
  const P_ = (k, lv) => FF.profitAt(L, k, lv, mults, pr.tier[k]), C_ = (k, lv, m) => FF.costOf(L, k, lv, m, pr.tier[k]), CC = (k) => FF.coachCost(L, k, pr.coach[k]);
  const rate = (active) => st.reduce((s, x, k) => s + ((x.lv > 0 && (active || x.coach)) ? P_(k, x.lv) / FF.STATIONS[k].time : 0), 0);
  let stopped = false; const done = [];
  const fire = (time, task) => { if (onEvent && onEvent(time, task)) stopped = true; };
  const open3 = () => who.tasks.map((_, i) => i).filter((i) => !done[i]).slice(0, 3);
  const claim = () => { if (!who) return; for (let again = true; again;) { again = false; for (const i of open3()) if (FF.taskDone({ stations: st, earned }, who.tasks[i])) { done[i] = true; again = true; fire(t, { t: 'task', i }); } } if (done.filter(Boolean).length === who.tasks.length) stopped = true; };
  function shop(time) {
    for (let guard = 0; guard < 5000; guard++) {
      let did = false; claim(); if (stopped) return;
      for (let k = 0; k < n; k++) if (st[k].lv > 0 && !st[k].coach && coins >= CC(k)) { coins -= CC(k); st[k].coach = true; fire(time, { t: 'coach', s: k }); did = true; if (stopped) return; }
      if (who) for (const i of open3()) { const q = who.tasks[i], x = st[q.s]; if (q.t === 'level' && x.lv && x.lv < q.n) { const c = C_(q.s, x.lv, q.n - x.lv); if (c <= coins) { coins -= c; x.lv = q.n; did = true; } } }
      if (did) continue;
      if (st.some((x, k) => x.lv > 0 && !x.coach && CC(k) <= coins + rate(true) * 60 + rate(false) * EVERY)) return; // it saves up for a coach it can have soon
      // the best buy it can afford within about a minute (it doesn't save up for things far out of reach,
      // except a new money maker that's in sight)
      let best = null; const reach = coins + rate(true) * 60;
      for (let k = 0; k < n; k++) {
        if (pr.tier[k] === Infinity) continue;
        const lv = st[k].lv, before = lv > 0 ? P_(k, lv) : 0;
        for (const m of lv === 0 ? [1] : [1, FF.nextMilestone(lv) - lv]) {
          const c = C_(k, lv, m), gain = (P_(k, lv + m) - before) / FF.STATIONS[k].time;
          const score = c / gain;
          if (c > reach && !(lv === 0 && c <= coins * 20)) continue; // it saves up for a new money maker that's in sight
          if (!best || score < best.score) best = { k, m, c, score };
        }
      }
      if (!best || coins < best.c) return;
      const opening = st[best.k].lv === 0;
      coins -= best.c; st[best.k].lv += best.m;
      if (opening) { fire(time, { t: 'open', s: best.k }); if (stopped) return; }
    }
  }
  for (const [a, b] of checkIns(t0, end)) {
    while (t < a && !stopped) { const dt = Math.min(300, a - t), r = rate(false), hy = Math.max(0, Math.min(dt, hypeUntil - t)); coins += r * (dt + hy); earned += r * (dt + hy); t += dt; onTick && onTick(t, st, earned); }
    if (stopped) break;
    if (t >= hypeReady) { hypeUntil = t + FF.HYPE_LENGTH / 1000; hypeReady = t + FF.HYPE_EVERY / 1000; }
    const stop = Math.min(b, end);
    while (t < stop && !stopped) {
      shop(t); if (stopped) break;
      const dt = Math.min(5, stop - t), r = rate(true) * (t < hypeUntil ? 2 : 1);
      coins += r * dt; earned += r * dt; t += dt; onTick && onTick(t, st, earned);
    }
  }
  return { st, earned, end: t, coins, rate: rate(false), done };
}

// Pick a board's prices, so money makers open one by one across the first part of it, each one's coach some time after it:
// each price is found in turn (in time order) by bisection. Every opening has a check-in of its own, and prices keep apart
// whatever happens: a coach costs at least COACH_MIN times what its money maker cost to open, and the next money maker at
// least OPEN_MIN times that coach. (If that makes one come later than planned, the ones after it move on too.)
const COACH_MIN = 5, OPEN_MIN = 10, GAP = EVERY;
function calibrate(L, t0, hours) {
  const n = FF.stationCount(L), T = hours * H, gap = sitting > T ? T / (3 * n) : GAP;
  const pr = { tier: Array(8).fill(Infinity), coach: Array(8).fill(Infinity) }; pr.tier[0] = 1; // not reachable until calibrated
  const ses = checkIns(t0, t0 + 2 * T), scale = FF.levelScale(L);
  const snap = (x) => { let best = null; for (const [a, b] of ses) { const y = Math.max(a + 20, Math.min(b - 20, x)); if (best == null || Math.abs(y - x) < Math.abs(best - x)) best = y; } return best; };
  // every season a little different: how fast they come at first, and how long a new one waits for its coach
  const bend = 1.05 + 0.35 * rnd(), wait = 0.3 + 0.3 * rnd(), openAt = (k) => 0.58 * T * Math.pow(k / (n - 1), bend), goals = [];
  for (let k = 0; k < n; k++) { if (k) goals.push({ t: 'open', s: k, at: openAt(k) }); goals.push({ t: 'coach', s: k, at: k < n - 1 ? openAt(k) + wait * (openAt(k + 1) - openAt(k)) : 0.65 * T }); }
  let last = t0, floor = 0; // floor: the least the next price may be, in coins
  for (const g of goals) {
    const key = g.t === 'open' ? 'tier' : 'coach', base = (g.t === 'open' ? FF.STATIONS[g.s].cost : FF.STATIONS[g.s].coach) * scale;
    const at = Math.max(snap(Math.max(t0 + g.at, last + gap)), last + 10);
    // each new money maker earns on at least 10× the scale of the one before it
    const lo0 = Math.max(floor > 0 ? Math.log10(floor / base) : -Infinity, g.t === 'open' ? Math.max(0, Math.log10(10 * pr.tier[g.s - 1] * FF.STATIONS[g.s - 1].profit / FF.STATIONS[g.s].profit)) : -3);
    const when = (x, until) => {
      pr[key][g.s] = Math.pow(10, x); let w = Infinity;
      playBoard(L, t0, (until - t0) / H, pr, null, (time, task) => { if (task.t === g.t && task.s === g.s) { w = time; return true; } return false; });
      return w;
    };
    let lo = lo0, hi = lo0 + 60;
    if (when(lo, at + 1) <= at) for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (when(mid, at + 1) <= at) lo = mid; else hi = mid; }
    const x = +Math.pow(10, lo).toPrecision(3); last = when(Math.log10(x), t0 + 3 * T); pr[key][g.s] = x;
    if (!isFinite(last)) throw new Error(`level ${L + 1}: ${g.t} ${g.s} never happens`);
    floor = g.t === 'open' ? FF.costOf(L, g.s, 0, 1, x) * COACH_MIN : FF.coachCost(L, g.s, x) * OPEN_MIN;
  }
  return pr;
}

const old = require('../levels.js');

// The tasks between the coaches, by when the bot gets there (a share of the level's time). The money makers and coaches fill
// the first two thirds; from there on something different comes due every so often, so the end is never one long wait.
const STEPS = [[0.1, 'level'], [0.25, 'level'], [0.4, 'earn'], [0.55, 'level'], [0.7, 'level'], [0.76, 'stars'], [0.82, 'level'], [0.88, 'earn'], [0.94, 'level']];

// node tune.js check [from] [to] [team.json]: plays the levels in levels.js with different teams (team.json: { cards, perks }), going
// after the tasks, and prints the hours it took, when each task was done (% of the time) and the longest wait between two.
if (process.argv[2] === 'check') {
  const [from, to, file] = [+process.argv[3] || 5, +process.argv[4] || 60, process.argv[5]];
  // A team like a real one at level L + 1: about 200 athletes and copies by level 12, 2500 by 31, 12000 by 61 (times `x`), rolled from boxes.
  const team = (L, x) => { const S = { level: 0, cards: {}, perks: { money: Math.min(10, Math.floor(x * L / 12)), speed: Math.min(10, Math.floor(x * L / 8)) } }; seed = 99;
    for (let l = 0; l < L; l++) { S.level = l; FF.giveStarters(S); for (let i = 0; i < Math.round(x * (8 + 4.6 * Math.pow(l, 1.1))); i += 10) for (const id of FF.rollCards('big', rnd, 0, l, FF.lineup(l).slice(0, FF.stationCount(l)))) S.cards[id] = (S.cards[id] || 0) + 1; }
    S.level = L; FF.giveStarters(S);
    for (const c of FF.CARDS) if (c.special && Math.round(x * L / 8)) S.cards[c.id] = Math.round(x * L / 8); // and legends won in events
    return S; };
  for (let L = from - 1; L < to; L++) {
    const teams = file ? { yours: JSON.parse(fs.readFileSync(file, 'utf8')) } : { small: team(L, 0.4), usual: team(L, 1), big: team(L, 2.5) };
    for (const [name, S] of Object.entries(teams)) {
      const at = [], tasks = FF.tasksFor(L); sitting = TARGET[L] < 3 ? 6 * H : 25 * 60;
      const r = playBoard(L, 0, 400, FF.pricesFor({ L }), null, (time, q) => { if (q.t === 'task') at[q.i] = time; return false; }, { S, tasks });
      const sz = FF.sizeFor({ ...S, level: L }, FF.newBoard(L)).map((x) => x / FF.par(L)); // the team next to the usual one (1), money maker by money maker
      const s = at.filter((x) => x != null).sort((a, b) => a - b), wait = Math.max(...s.map((x, i) => x - (s[i - 1] || 0)));
      console.log(`L${L + 1} ${name.padEnd(5)} ${(r.end / H).toFixed(1)}h awake (planned ${(TARGET[L] * AWAKE).toFixed(1)})  longest wait ${(wait / H).toFixed(1)}h = ${Math.round(wait / r.end * 100)}%  team ${sz.map((x) => x.toFixed(1)).join('/')}  ${tasks.map((q, i) => `${q.t[0]}${q.s ?? ''}:${Math.round(at[i] / r.end * 100)}`).join(' ')}`);
    }
  }
  process.exit(0);
}

const levels = [], rows = [];
let t = 0;
for (let L = 0; L < TARGET.length; L++) {
  const target = TARGET[L] * (L < 5 ? 1 : AWAKE), T = target * H, ev = [], snaps = [], reached = {};
  sitting = T < 2 * H ? 6 * H : 25 * 60;
  const pr = calibrate(L, t, target);
  const r = playBoard(L, t, target, pr, (time, st, earned) => {
    st.forEach((x, k) => { for (const m of NICE) if (x.lv >= m && !reached[k + ':' + m]) reached[k + ':' + m] = time; });
    while (snaps.length < STEPS.length && time >= t + STEPS[snaps.length][0] * T) snaps.push({ time, earned, stars: FF.starsOf({ stations: st }) });
  }, (time, task) => { ev.push({ time, task }); });
  const tasks = [], asked = {}; let lastS = -1, lastStars = 0;
  if (L === 0) tasks.push({ t: 'earn', n: 10 });
  snaps.forEach((s, i) => {
    const kind = STEPS[i][1];
    if (kind === 'earn') { ev.push({ time: s.time, task: { t: 'earn', n: FF.niceNum(s.earned) } }); return; }
    if (kind === 'stars' && s.stars > lastStars) { lastStars = s.stars; ev.push({ time: s.time, task: { t: 'stars', n: s.stars } }); return; }
    // the upgrade the bot reached closest to this moment: another money maker than last time if there's one, and more than was asked before
    const o = Object.entries(reached).map(([key, time]) => { const [k, m] = key.split(':').map(Number); return { k, m, time, off: Math.abs(time - s.time) / T + (k === lastS ? 0.08 : 0) }; })
      .filter((x) => x.m >= 10 && x.m > (asked[x.k] || 0) && x.time > t + (STEPS[i][0] - 0.12) * T).sort((a, b) => a.off - b.off || b.m - a.m)[0];
    if (!o) return;
    asked[o.k] = o.m; lastS = o.k; ev.push({ time: o.time, task: { t: 'level', s: o.k, n: o.m } });
  });
  const goal = FF.niceNum(r.earned);
  ev.sort((a, b) => a.time - b.time);
  // Opening a money maker is its own task only in the first two levels; after that, hiring its coach covers it.
  for (const e of ev) if ((e.task.t !== 'open' || L < 2) && !(e.task.t === 'coach' && e.task.s === 0 && L > 2)) tasks.push(e.task);
  tasks.push({ t: 'earn', n: goal });
  levels.push({ tasks, tier: pr.tier, coach: pr.coach });
  const goalTimes = []; for (const e of ev) if (e.task.t === 'open') goalTimes.push(Math.round((e.time - t) / T * 100));
  rows.push(`L${String(L + 1).padStart(2)} ${String(TARGET[L]).padStart(5)}h  tasks ${String(tasks.length).padStart(2)}  ${r.st.map((s) => s.lv).join(',')}  opens at ${goalTimes.join(',')}%  goal ${FF.fmt(goal)}`);
  t = r.end;
}
// A board plays the same if all its prices are scaled by one number, so scale each level (and event)
// by a power of ten to make the final goals only go up from one to the next.
// (Faster at first, so the numbers carry on from the levels before; saves never see a level's goal go down.)
function smooth(list, from) {
  let prev = -Infinity;
  list.forEach((d, L) => {
    if (L < from) { prev = Math.log10(d.tasks.at(-1).n); return; }
    const raw = Math.log10(d.tasks.at(-1).n), want = Math.max(raw, prev + (L < 12 ? 3.8 : 0.7)), f = Math.pow(10, Math.ceil(want - raw - 1e-9));
    d.tier = d.tier.map((x) => x === Infinity || x == null ? 1 : +(x * f).toPrecision(3));
    d.coach = d.coach.map((x) => x === Infinity || x == null ? 1 : +(x * f).toPrecision(3));
    d.tasks = d.tasks.map((t) => t.t === 'earn' ? { ...t, n: +(t.n * f).toPrecision(2) } : t);
    prev = Math.log10(d.tasks.at(-1).n);
  });
}
// The first KEEP levels stay exactly as they are (saves hold which tasks are done by number, and coins at these prices), and
// so do the old events' goals. After changing levels people are in the middle of, a board needs moving over: PRICES and
// repriced() in engine.js. KEEP=0 makes everything new.
const KEEP = process.env.KEEP == null ? 60 : +process.env.KEEP;
if (KEEP) levels.splice(0, KEEP, ...old.levels.slice(0, KEEP));
smooth(levels, KEEP);
const events = old.events;
// Past the tuned levels the last five repeat in bigger leagues (prices ×10 each league, same game),
// with goals a bit higher each time round.
const grow = 1.2, eventGrow = 2;
console.log(rows.join('\n'));
console.log('grow per 5 levels after the tuned ones:', grow, ' events:', eventGrow);
const out = `// Made by tools/tune.js (don't edit by hand): the tasks for each level and the prize goals for events.\n(function (r) { const D = ${JSON.stringify({ levels, events, grow, eventGrow })};\n if (typeof module === 'object' && module.exports) module.exports = D; else r.FF_LEVELS = D; })(typeof window !== 'undefined' ? window : globalThis);\n`;
if (!process.env.DRY) fs.writeFileSync(path.join(__dirname, '..', 'levels.js'), out);
