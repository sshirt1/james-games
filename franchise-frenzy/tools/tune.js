// (Events with challenges, the ones played from Dec 31, 2026 on, are made by tune-events.js.)
// Plays every level (and an event at every level) with a bot on a daily check-in schedule and writes
// levels.js, so each level's tasks and each event's prize goals match how far a player gets in the target time.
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
// When the bot reaches each prize tier, as a share of the event: the last ones take almost the whole 3½ days.
const TIER_AT = Array.from({ length: FF.EVENT_TIERS }, (_, i) => 0.95 * Math.pow((i + 1) / FF.EVENT_TIERS, 1.4));

// Check-ins: day 0 starts 16:00 with a 75-min play; then a player who peeks in every half hour from
// 7:30 to 22:30 (2 minutes each time). Coached money makers earn the same whether or not you watch,
// so this mostly means buying things on time; someone who plays less just takes longer.
const SESS = [[16 * H, 16 * H + 75 * 60]];
for (let d = 1; d < 1000; d++) for (let h = 7.5; h <= 22.5; h += 0.5) SESS.push([d * 24 * H + h * H, d * 24 * H + h * H + 120]);
const nextSessionStart = (t) => { const s = SESS.find(([a, b]) => b > t); return Math.max(t, s[0]); };

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const NICE = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
const niceDown = (n) => { let r = 0; for (const x of NICE) if (x <= n) r = x; return r; };

const P = { level: 0, cards: {}, gems: 10, boxes: { locker: 1, big: 0 }, nextFree: 16 * H + FF.FREE_BOX_EVERY / 1000 };
function openAll(t) {
  while (t >= P.nextFree) { P.boxes.locker++; P.nextFree += FF.FREE_BOX_EVERY / 1000; }
  while (P.gems >= FF.BOXES.locker.price) { P.gems -= FF.BOXES.locker.price; P.boxes.locker++; }
  for (const k of ['locker', 'big']) while (P.boxes[k] > 0) { P.boxes[k]--; for (const id of FF.rollCards(k, rnd, 0, P.level)) P.cards[id] = (P.cards[id] || 0) + 1; }
}

// Play one board from t0 to t0 + hours with the given prices ({ tier, coach }).
// onTick(time, st, earned) is called as it goes; onEvent(time, task) when it opens or coaches one (return true to stop).
function playBoard(L, event, t0, hours, pr, onTick, onEvent) {
  const n = event ? Math.max(4, FF.stationCount(L)) : FF.stationCount(L), sport = event ? null : L % 5;
  const st = Array.from({ length: n }, (_, k) => ({ lv: k === 0 ? 1 : 0, coach: false }));
  let coins = 0, earned = 0, t = t0, hypeUntil = -1, hypeReady = -1;
  const end = t0 + hours * H;
  let mults = FF.boardMults({ cards: P.cards }, { L, event, stations: Array(n) });
  const P_ = (k, lv) => FF.profitAt(L, k, lv, mults, pr.tier[k]), C_ = (k, lv, m) => FF.costOf(L, k, lv, m, pr.tier[k]), CC = (k) => FF.coachCost(L, k, pr.coach[k]);
  const rate = (active) => st.reduce((s, x, k) => s + ((x.lv > 0 && (active || x.coach)) ? P_(k, x.lv) / FF.STATIONS[k].time : 0), 0);
  let stopped = false;
  const fire = (time, task) => { if (onEvent && onEvent(time, task)) stopped = true; };
  function shop(time) {
    for (let guard = 0; guard < 5000; guard++) {
      let did = false;
      for (let k = 0; k < n; k++) if (st[k].lv > 0 && !st[k].coach && coins >= CC(k)) { coins -= CC(k); st[k].coach = true; fire(time, { t: 'coach', s: k }); did = true; }
      if (stopped) return;
      if (did) continue;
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
  let si = SESS.findIndex(([, b]) => b > t);
  while (t < end && !stopped) {
    const [a, b] = SESS[si];
    if (t < a) { // away: coaches earn, up to the cap (in 10-minute steps, so goals can land mid-way)
      const stop = Math.min(a, end), capEnd = (si > 0 ? SESS[si - 1][1] : t) + FF.AWAY_CAP / 1000, r = rate(false);
      while (t < stop) {
        const dt = Math.min(600, stop - t), paid = Math.max(0, Math.min(t + dt, capEnd) - t);
        const hy = Math.max(0, Math.min(paid, hypeUntil - t));
        coins += r * (paid + hy); earned += r * (paid + hy); t += dt; onTick && onTick(t, st, earned);
      }
      continue;
    }
    if (t >= hypeReady) { hypeUntil = t + FF.HYPE_LENGTH / 1000; hypeReady = t + FF.HYPE_EVERY / 1000; }
    if (!event) { openAll(t); mults = FF.boardMults({ cards: P.cards }, { L, event, stations: Array(n) }); }
    const stop = Math.min(b, end);
    while (t < stop && !stopped) {
      shop(t); if (stopped) break;
      const dt = Math.min(5, stop - t), r = rate(true) * (t < hypeUntil ? 2 : 1);
      coins += r * dt; earned += r * dt; t += dt; onTick && onTick(t, st, earned);
    }
    if (t >= b) si++;
  }
  return { st, earned, end: t };
}

// Pick a board's prices so money makers open spread across the first part of it and each coach comes
// some time after its money maker opened: each one is found in turn (in time order) by bisection.
let undo = () => {}; const after = (f) => { undo = f; };
function calibrate(L, event, t0, hours) {
  const n = event ? Math.max(4, FF.stationCount(L)) : FF.stationCount(L), span = event ? 0.5 : 0.6, T = hours * H;
  const pr = { tier: Array(8).fill(Infinity), coach: Array(8).fill(Infinity) }; pr.tier[0] = 1; // not reachable until calibrated
  const open = [0]; for (let k = 1; k < n; k++) open[k] = span * T * Math.pow(k / (n - 1), 1.3);
  const goals = [];
  for (let k = 1; k < n; k++) goals.push({ t: 'open', s: k, at: open[k] });
  for (let k = 0; k < n; k++) goals.push({ t: 'coach', s: k, at: k < n - 1 ? open[k] + 0.6 * (open[k + 1] - open[k]) : open[k] + 0.5 * (0.85 * T - open[k]) });
  // The bot only buys during check-ins: move each goal to the nearest check-in inside the board's time,
  // spreading the ones that land in the same check-in across it.
  const end = t0 + T, ses = SESS.filter(([a, b]) => b > t0 && a < end).map(([a, b]) => [Math.max(a, t0), Math.min(b, end)]);
  goals.sort((a, b) => a.at - b.at);
  const groups = ses.map(() => []);
  for (const g of goals) {
    const w = t0 + g.at; let j = 0, best = Infinity;
    ses.forEach(([a, b], i) => { const d = w < a ? a - w : w > b ? w - b : 0; if (d < best) { best = d; j = i; } });
    groups[j].push(g);
  }
  groups.forEach((gs, j) => { const [a, b] = ses[j]; gs.forEach((g, i) => { g.at = a - t0 + (b - a) * (i + 1) / (gs.length + 1); }); });
  for (const g of goals) {
    const key = g.t === 'open' ? 'tier' : 'coach';
    // each new money maker earns on at least 10× the scale of the one before it
    let lo = g.t === 'open' ? Math.max(0, Math.log10(10 * pr.tier[g.s - 1] * FF.STATIONS[g.s - 1].profit / FF.STATIONS[g.s].profit)) : -3, hi = lo + 60;
    const happensBy = (x) => {
      pr[key][g.s] = Math.pow(10, x);
      let when = Infinity;
      const keep = JSON.stringify(P), keepSeed = seed; // trial runs mustn't spend the bot's boxes
      after(() => { Object.assign(P, JSON.parse(keep)); seed = keepSeed; });
      playBoard(L, event, t0, (g.at + 1) / H, pr, null, (time, task) => { if (task.t === g.t && task.s === g.s) { when = time - t0; return true; } return false; });
      undo();
      return when < g.at;
    };
    if (!happensBy(lo)) {
      // too late even at the lowest price we'd like: an opening gets the highest price that still comes in time
      // (a coach is just left cheap)
      const same = Math.max(0, lo - 1); // at least the same scale as the one before
      if (g.t !== 'open' || !happensBy(same)) { pr[key][g.s] = Math.pow(10, g.t === 'open' ? same : lo); continue; }
      hi = lo; lo = same;
    }
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (happensBy(mid)) lo = mid; else hi = mid; }
    pr[key][g.s] = +Math.pow(10, hi).toPrecision(3);
  }
  // Last check: anything that never happens on this board gets cheaper until it does.
  for (let tries = 0; tries < 60; tries++) {
    const seen = new Set(), keep = JSON.stringify(P), keepSeed = seed;
    playBoard(L, event, t0, hours * 0.95, pr, null, (time, task) => { seen.add(task.t + task.s); return false; });
    Object.assign(P, JSON.parse(keep)); seed = keepSeed;
    const miss = goals.find((g) => !seen.has(g.t + g.s));
    if (!miss) break;
    const key = miss.t === 'open' ? 'tier' : 'coach';
    pr[key][miss.s] = +(pr[key][miss.s] / 4).toPrecision(3);
  }
  return pr;
}

// Event prize goals for a player who is on level E+1, starting at time t.
const events = [];
function tuneEvent(E, t) {
  if (events[E]) return;
  const pr = calibrate(E, true, t, EVENT_HOURS);
  const at = TIER_AT.map((f) => t + f * EVENT_HOURS * H), goals = [];
  playBoard(E, true, t, EVENT_HOURS, pr, (time, st, earned) => { while (goals.length < at.length && time >= at[goals.length]) goals.push(FF.niceNum(earned)); });
  for (let i = 1; i < goals.length; i++) if (goals[i] <= goals[i - 1]) goals[i] = FF.niceNum(goals[i - 1] * 1.3);
  events[E] = { goals, tier: pr.tier, coach: pr.coach };
}
// Event prizes the bot collects (it reaches 24 of 30 tiers): added when each event ends.
let slot = 100, nextEventEnd = 16 * H + EVENT_HOURS * H;
function eventPrizes(t, level) {
  while (t >= nextEventEnd) {
    const E = Math.max(0, level - 1);
    for (let i = 0; i < 24; i++) { const r = FF.eventReward(E, i); P.gems += r.gems; if (r.box) P.boxes[r.box]++; if (r.star) { const id = FF.eventStar(slot); P.cards[id] = (P.cards[id] || 0) + r.star; } }
    slot++;
    nextEventEnd += EVENT_HOURS * H;
  }
}

const levels = [], rows = [], diag = [];
let t = 16 * H;
for (let L = 0; L < TARGET.length; L++) {
  tuneEvent(Math.max(0, L - 1), t);
  P.level = L;
  const target = TARGET[L], ev = [], snaps = [], fr = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const pr = calibrate(L, false, t, target);
  const r = playBoard(L, false, t, target, pr, (time, st, earned) => {
    while (snaps.length < fr.length && time >= t + fr[snaps.length] * target * H) snaps.push({ time, lv: st.map((s) => s.lv), earned });
  }, (time, task) => { ev.push({ time, task }); });
  const tasks = [];
  if (L === 0) tasks.push({ t: 'earn', n: 10 });
  // Upgrade goals from where the bot was at each snapshot, rotating through the money makers.
  snaps.forEach((s, i) => {
    const owned = s.lv.map((lv, k) => [k, lv]).filter(([, lv]) => lv >= 5);
    if (!owned.length) return;
    const [k, lv] = owned[(i * 3 + L) % owned.length], n = niceDown(lv);
    if (n >= 5 && !ev.some((e) => e.task.t === 'level' && e.task.s === k && e.task.n >= n)) ev.push({ time: s.time, task: { t: 'level', s: k, n } });
  });
  const mid = snaps[2], goal = FF.niceNum(r.earned);
  if (mid && mid.earned > 0 && FF.niceNum(mid.earned) < goal / 3) ev.push({ time: mid.time, task: { t: 'earn', n: FF.niceNum(mid.earned) } });
  ev.sort((a, b) => a.time - b.time);
  // Opening a money maker is its own task only in the first two levels; after that, hiring its coach covers it.
  for (const e of ev) if ((e.task.t !== 'open' || L < 2) && !(e.task.t === 'coach' && e.task.s === 0 && L > 2)) tasks.push(e.task);
  tasks.push({ t: 'earn', n: goal });
  levels.push({ tasks, tier: pr.tier, coach: pr.coach });
  tasks.forEach((_, i) => { const w = FF.taskReward(L, i); P.gems += w.gems; if (w.box) P.boxes[w.box]++; });
  const lr = FF.levelReward(L); P.gems += lr.gems; P.boxes.big++;
  eventPrizes(r.end, L + 1);
  if (process.env.DIAG) {
    // when each money maker opened (o) and got its coach (c), in minutes from the level's start,
    // and each one's share of the money at the end
    const m = (x) => Math.round((x - t) / 60);
    const mults = FF.boardMults({ cards: P.cards }, { L, stations: Array(8) }), rates = r.st.map((x, k) => x.lv ? FF.profitAt(L, k, x.lv, mults, pr.tier[k]) / FF.STATIONS[k].time : 0), tot = rates.reduce((a, b) => a + b, 0);
    diag.push(`L${L + 1} ${target}h | ` + r.st.map((_, k) => {
      const o = k === 0 ? t : (ev.find((e) => e.task.t === 'open' && e.task.s === k) || {}).time, c = (ev.find((e) => e.task.t === 'coach' && e.task.s === k) || {}).time;
      return `${k}:o${o != null ? m(o) : '-'}/c${c != null ? m(c) : '-'}/${Math.round(rates[k] / tot * 100)}%`;
    }).join('  '));
  }
  rows.push(`L${String(L + 1).padStart(2)} ${String(target).padStart(5)}h  day ${String(Math.floor(r.end / 24 / H)).padStart(3)}  tasks ${String(tasks.length).padStart(2)}  ${r.st.map((s) => s.lv).join(',')}  goal ${FF.fmt(goal)}  event top ${FF.fmt(events[Math.max(0, L - 1)].goals.at(-1))}`);
  t = nextSessionStart(r.end);
}
for (let E = TARGET.length - 1; E < TARGET.length; E++) tuneEvent(E, t);
// A board plays the same if all its prices are scaled by one number, so scale each level (and event)
// by a power of ten to make the final goals only go up from one to the next.
function smooth(list, goalsOf, step) {
  let prev = -Infinity;
  for (const d of list) {
    const raw = Math.log10(goalsOf(d).at(-1)), want = Math.max(raw, prev + step), f = Math.pow(10, Math.ceil(want - raw - 1e-9));
    d.tier = d.tier.map((x) => x === Infinity || x == null ? 1 : +(x * f).toPrecision(3));
    d.coach = d.coach.map((x) => x === Infinity || x == null ? 1 : +(x * f).toPrecision(3));
    if (d.tasks) d.tasks = d.tasks.map((t) => t.t === 'earn' ? { ...t, n: FF.niceNum(t.n * f) } : t); else d.goals = d.goals.map((n) => FF.niceNum(n * f));
    prev = Math.log10(goalsOf(d).at(-1));
  }
}
smooth(levels, (d) => d.tasks.filter((x) => x.t === 'earn').map((x) => x.n), 0.5);
smooth(events, (d) => d.goals, 0.5);
for (const e of events) for (let i = 1; i < e.goals.length; i++) if (e.goals[i] <= e.goals[i - 1]) e.goals[i] = FF.niceNum(e.goals[i - 1] * 1.3);
// Levels people are already playing keep their tasks and prices exactly (saves hold which tasks are done by number),
// and so do the old events' goals. KEEP=0 makes everything new.
const KEEP = process.env.KEEP == null ? 9 : +process.env.KEEP;
if (KEEP) { const old = require('../levels.js'); levels.splice(0, KEEP, ...old.levels.slice(0, KEEP)); events.splice(0, events.length, ...old.events); }
// Past the tuned levels the last five repeat in bigger leagues (prices ×10 each league, same game),
// with goals a bit higher each time round since athletes keep getting better.
const grow = 2, eventGrow = 2;
console.log(rows.join('\n'));
if (process.env.DIAG) console.log(diag.join('\n'));
console.log('grow per 5 levels after the tuned ones:', grow, ' events:', eventGrow, '  athletes copies:', Object.values(P.cards).reduce((a, b) => a + b, 0));
const out = `// Made by tools/tune.js (don't edit by hand): the tasks for each level and the prize goals for events.\n(function (r) { const D = ${JSON.stringify({ levels, events, grow, eventGrow })};\n if (typeof module === 'object' && module.exports) module.exports = D; else r.FF_LEVELS = D; })(typeof window !== 'undefined' ? window : globalThis);\n`;
if (!process.env.DRY) fs.writeFileSync(path.join(__dirname, '..', 'levels.js'), out);
