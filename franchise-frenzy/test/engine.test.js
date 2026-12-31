// node franchise-frenzy/test/engine.test.js
const assert = require('assert');
const FF = require('../engine.js');

// Costs and buying
let S = FF.newGame(0), B = S.main;
assert.equal(B.stations.length, 3); assert.equal(B.stations[0].lv, 1);
assert(FF.tap(B, 0)); assert(!FF.tap(B, 0), 'already running');
FF.advance(S, 1000, 1000);
assert.equal(B.coins, 1); assert.equal(B.stations[0].run, false); assert.equal(S.lifetime, 1);
B.coins = 1000;
assert(FF.buy(S, B, 0, 9)); assert.equal(B.stations[0].lv, 10);
assert.equal(FF.profitAt(0, 0, 10, null), 20, 'level 10 doubles');
assert(Math.abs(FF.costOf(0, 0, 0, 3) - (4 + 4 * 1.07 + 4 * 1.07 ** 2)) < 1e-9);
const n = FF.maxAffordable(0, 0, 10, 500); assert(FF.costOf(0, 0, 10, n) <= 500 && FF.costOf(0, 0, 10, n + 1) > 500);
assert.equal(FF.nextMilestone(1000), 1100); assert.equal(FF.milestonesHit(1250), 17 + 2);

// Coaches run by themselves, and Hype stops on time
S = FF.newGame(0); B = S.main; const cc = FF.bCoach(S, B, 0); assert(cc > 0);
B.coins = cc - 1; assert(!FF.hire(S, B, 0)); B.coins = cc; assert(FF.hire(S, B, 0)); assert.equal(B.coins, 0);
// each level has its own prices: later money makers earn on a much bigger scale
for (let L = 0; L < FF.TUNED + 20; L++) {
  const p = FF.pricesFor({ L }), n = FF.stationCount(L), rate = (k) => p.tier[k] * FF.STATIONS[k].profit / FF.STATIONS[k].time;
  for (let k = 1; k < n; k++) assert(rate(k) >= rate(k - 1) * 0.4, `L${L} station ${k} isn't much weaker`);
  assert(rate(n - 1) > rate(0) * 1e3, `L${L} the last money maker is much bigger`);
}
FF.advance(S, 5000, 5000); assert.equal(B.earned, 5);
S.hypeUntil = 7000; FF.advance(S, 4000, 9000); assert.equal(B.earned, 5 + 2 * 2 + 2);

// Tasks: claim in the order shown, then win the season
S = FF.newGame(0);
const tasks = FF.tasksFor(0); assert(tasks.length >= 5);
assert.deepEqual(FF.visibleTasks(S), [0, 1, 2]);
assert.equal(FF.claimTask(S, 0), null, 'not done yet');
S.main.earned = 1e12; S.main.stations.forEach((st) => { st.lv = 1000; st.coach = true; });
for (let i = 0; i < tasks.length; i++) assert(FF.claimTask(S, i), 'task ' + i);
assert(FF.levelComplete(S));
const g = S.gems, r = FF.nextLevel(S);
assert.equal(S.level, 1); assert.equal(S.gems, g + r.gems); assert.equal(S.trophies, 1); assert.equal(S.boxes.locker, 1 + tasks.filter((_, i) => FF.taskReward(0, i).box).length + 1); assert.equal(FF.levelReward(10).box, 'big'); assert.equal(S.main.coins, 0);
assert.deepEqual(FF.seasonsBySport({ level: 7 }), [2, 2, 1, 1, 1]);

// Every level has sensible tasks, including endless ones past the tuned levels
assert(FF.TUNED >= 40);
for (let L = 0; L < FF.TUNED + 40; L++) {
  const li = FF.levelInfo(L), t = li.tasks; assert(t.length >= 5, 'level ' + L);
  for (const x of t) { if (x.s != null) assert(x.s < li.n, `level ${L} task station`); if (x.n != null) assert(x.n > 0 && isFinite(x.n), `level ${L} goal`); }
  assert.equal(t.at(-1).t, 'earn');
  if (L >= 5) assert(t.at(-1).n > FF.tasksFor(L - 5).at(-1).n, `level ${L} harder than ${L - 5}`);
  const goals = FF.eventGoals(L); assert.equal(goals.length, FF.EVENT_TIERS);
  for (let i = 1; i < goals.length; i++) assert(goals[i] > goals[i - 1], `event ${L} goals go up`);
}
assert.equal(FF.leagueOf(0).name, 'Backyard League'); assert.equal(FF.leagueOf(65).name, 'Dynasty League 3');

// Athletes: home sport counts double
S = FF.newGame(0);
const hank = FF.CARDS.find((c) => c.sport === 0 && c.station === 'snacks' && c.rarity === 'common');
S.cards = { [hank.id]: 3 }; // level 2
assert.equal(FF.cardMults(S.cards, 0).snacks, 1 + 0.25 * 2 * 2);
assert.equal(FF.cardMults(S.cards, 1).snacks, 1 + 0.25 * 2);
assert.equal(FF.cardMults(S.cards, null).snacks, 1.5);
{ const pal = FF.CARDS.find((c) => c.station === 'snacks' && c.rarity === 'epic' && c.sport), leg = FF.CARDS.find((c) => c.rarity === 'legendary' && !c.special && !c.fast && c.sport === 1); // athletes add up
  assert(Math.abs(FF.cardMults({ ...S.cards, [pal.id]: 1, [leg.id]: 1 }, null).snacks - (1 + 0.5 + 1 + 0.2)) < 1e-9); assert(Math.abs(FF.cardMults({ [leg.id]: 1 }, 1).tv - 1.4) < 1e-9); }
// the same mix of rarities for every money maker, and the biggest stars are epic
for (const x of Object.values(FF.KIND)) { const n = (q) => FF.CARDS.filter((c) => c.station === x.id && c.rarity === q).length, m = x.from ? 1 : 2; assert.deepEqual([n('epic'), n('rare'), n('common')], [m, 2 * m, 2 * m], x.id); }
for (const who of ['V. Wembanyama', 'S. Ohtani', 'P. Mahomes', 'L. Messi', 'C. McDavid']) assert.equal(FF.CARDS.find((c) => c.name === who).rarity, 'epic');
assert.equal(FF.CARDS.filter((c) => !c.special && !c.fast).length, 225);
assert.equal(new Set(FF.CARDS.map((c) => c.id)).size, FF.CARDS.length, 'athlete ids are unique');
for (const st of FF.STATIONS) for (let sp = 0; sp < 5; sp++) assert.equal(FF.CARDS.filter((c) => c.sport === sp && c.station === st.id && !c.set).length, 2, 'two stars per money maker per sport');
// a coach's price stays the same whatever athletes you have or money makers you upgrade
{ const B0 = FF.newBoard(0), before = FF.bCoach(FF.newGame(0), B0, 1); B0.stations[0].lv = 80; B0.stations[1].lv = 50;
  assert.equal(FF.bCoach(S, B0, 1), before); assert.equal(FF.coachCost(0, 1), FF.STATIONS[1].coach * FF.levelScale(0)); }
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const got = FF.openBox(S, 'locker', rnd); assert.equal(got.length, 4); assert.equal(S.boxes.locker, 0);
assert(got.every((x) => !FF.CARD[x.id].special), 'event athletes only come from events');
for (let i = 0; i < 300; i++) assert(FF.rollCards('big', rnd).every((id) => !FF.CARD[id].hof), 'Hall of Famers only come from scouting');
assert.equal(FF.openBox(S, 'locker', rnd), null);
// at least half of every box help this season
{ const Q = FF.newGame(0); for (const L of [3, 12, 25, 52, 70]) { Q.level = L; Q.main = FF.newSeason(Q, L); const now = FF.itemsOf(Q.main).slice(0, Q.main.stations.length); for (const box of ['locker', 'big']) for (let i = 0; i < 60; i++) { Q.boxes[box] = 1; const g = FF.openBox(Q, box, rnd); assert(g.filter((x) => !FF.CARD[x.id].station || now.includes(FF.CARD[x.id].station)).length >= g.length / 2); } } }
// a new kind of money maker brings a free athlete, once
{ const Q = FF.newGame(0); Q.level = 4; Q.main = FF.newSeason(Q, 4); FF.tasksFor(4).forEach((_, i) => { Q.main.claimed[i] = true; }); const r = FF.nextLevel(Q); assert.equal(r.starters.length, 1); assert.equal(FF.CARD[r.starters[0]].station, 'lemonade'); assert.equal(FF.CARD[r.starters[0]].sport, 0); assert.equal(Q.cards[r.starters[0]], 1); assert.deepEqual(FF.giveStarters(Q), []); }
assert(!FF.claimFreeBox(S, 0)); assert(FF.claimFreeBox(S, FF.FREE_BOX_EVERY)); assert.equal(S.boxes.locker, 1);
// 🌟 Fame: scouting a chosen athlete, front-office upgrades
S = FF.newGame(0); S.fame = 30;
assert(!FF.scout(S, 'ev-rivalry'), 'event legends can\'t be scouted');
assert(FF.scout(S, 'bb0') && S.cards.bb0 === 1 && S.fame === 5);
assert(!FF.scout(S, 'bb17')); S.fame = 500; assert(FF.scout(S, 'bb17') && S.fame === 0);
S.fame = 30; assert(FF.buyPerk(S, 'money') && FF.perkLevel(S, 'money') === 1 && FF.perkPrice(S, 'money') === 90);
const plain = FF.cardMults(S.cards, 0).tickets; assert(Math.abs(FF.boostMults(S, 0).tickets - plain * 1.2) < 1e-9, 'Marketing ×1.2');
S.perks.coach = 2; const B9 = FF.newBoard(9); assert(Math.abs(FF.bCoach(S, B9, 1) / FF.coachCost(9, 1, FF.pricesFor(B9).coach[1]) - 0.85 * 0.85) < 1e-9);
S.perks.scout = 1; S.boxes.locker = 1; assert.equal(FF.openBox(S, 'locker', rnd).length, 5);
S.perks.boxes = 3; S.freeBoxAt = 0; FF.claimFreeBox(S, 1000); assert.equal(S.freeBoxAt, 1000 + 3 * 3600e3);
assert.equal(FF.awayCap({ perks: { away: 2 } }), 16 * 3600e3);
// season wins and every 5th event prize give Fame
assert(FF.levelReward(0).fame > 0 && FF.eventReward(3, 4).fame > 0 && !FF.eventReward(3, 5).fame);
// 💎 today's deals: three different athletes, same for everyone, once each
const day = FF.dealDay(5e12), deals = FF.dealsFor(day);
assert.equal(new Set(deals.map((d) => d.id)).size, 4); assert.deepEqual(FF.dealsFor(day), deals);
assert(deals.slice(0, 3).every((d) => !FF.CARD[d.id].fast) && FF.CARD[deals[3].id].fast, 'three athletes and a ⚡ speedster');
S.gems = 1000; assert(FF.buyDeal(S, 0, 5e12) && !FF.buyDeal(S, 0, 5e12) && FF.dealBought(S, 0, 5e12) && !FF.dealBought(S, 0, 5e12 + 86400e3));

// Events: one always on, prizes for tiers, owed prizes paid when it ends
S = FF.newGame(0); S.level = 4; S.main = FF.newBoard(4);
const t0 = Date.UTC(2026, 11, 17, 12); // (an event from before the challenges)
FF.ensureEvent(S, t0);
const ev = S.event, info = FF.eventInfo(ev.slot);
assert(info.startsAt <= t0 && t0 < info.endsAt); assert.equal(ev.E, 3); assert.equal(ev.board.stations.length, 4);
assert.equal(FF.ensureEvent(S, t0 + 1000), null); assert.equal(S.event, ev, 'same event');
ev.board.earned = FF.eventGoals(3)[5];
const gems = S.gems, got2 = FF.grantEventTiers(S);
assert.equal(got2.length, 6); assert(S.gems > gems); assert(!S.cards['ev-' + ev.id]);
ev.board.earned = FF.eventGoals(3)[9]; FF.grantEventTiers(S); assert.equal(S.cards['ev-' + ev.id], 1, 'event athlete at tier 10');
assert(Math.abs(FF.eventScore(S) - 10) < 1e-9);
ev.board.earned = FF.eventGoals(3)[12];
const owed = FF.ensureEvent(S, info.endsAt + 1);
assert.equal(owed.length, 3); assert.notEqual(S.event.slot, ev.slot);
// event board stops when the event ends
S.cards = {}; S.event.board.coins = FF.bCoach(S, S.event.board, 0); assert(FF.hire(S, S.event.board, 0));
const e2 = S.event, per = FF.bProfit(e2.board, 0, 1, FF.cardMults({}, null)); FF.advance(S, 10000, e2.endsAt + 5000); assert.equal(e2.board.earned, 5 * per);

// Events with challenges, from slot CHALLENGES_FROM on; one that's already being played stays as it was
assert.equal(FF.eventInfo(FF.CHALLENGES_FROM).startsAt, Date.UTC(2026, 11, 31, 12));
{ const C = require('../challenges.js'), from = FF.eventInfo(FF.CHALLENGES_FROM).startsAt;
  S = FF.newGame(0); S.level = 6; FF.ensureEvent(S, from - 1000); assert(!S.event.board.size && FF.eventTasks(S.event).length === 30);
  FF.ensureEvent(S, from + 1000); assert(S.event.board.size); assert.equal(FF.eventTasks(S.event).length, FF.CHALLENGES);
  for (let k = 4; k <= 8; k++) for (const e of FF.EVENTS) { const list = C[k].lists[e.id];
    assert.equal(list.length, FF.CHALLENGES); assert.equal(list[0].t, 'open');
    for (let i = 0; i < list.length; i++) { const q = list[i]; if (q.s != null) assert(q.s < k); if (q.n != null) assert(q.n > 0 && isFinite(q.n));
      if (i) assert(!(q.t === 'earn' && list[i - 1].t === 'earn'), `${k} ${e.id} ${i}: not two earns in a row`); }
    for (const kind of ['level', 'stars', 'earn', 'haul']) { const by = {}; for (const q of list) if (q.t === kind) { const key = q.s ?? ''; assert(!(by[key] >= q.n), `${k} ${e.id} ${kind} goes up`); by[key] = q.n; } } }
  // a strong team gets a small head start only, and athletes added during the event help a little
  const strong = FF.newGame(0); strong.level = 6; for (const c of FF.CARDS) strong.cards[c.id] = 6; FF.ensureEvent(strong, from + 1000);
  const bb = FF.boardBoosts(strong, strong.event.board), m1 = bb.mult; for (const id in m1) { const k = FF.STATIONS.findIndex((x) => x.id === id), all = m1[id] * bb.speed[k];
    if (k < strong.event.board.stations.length) assert(all <= 1.2501 && all > 1.2 - 1e-9 && bb.speed[k] > 1 && m1[id] > 1, id); }
  strong.cards['ev-winter'] += 9; assert(FF.boardMults(strong, strong.event.board).tickets > m1.tickets);
  // challenges come one after the other; Hype counts
  const B2 = S.event.board, list = FF.eventTasks(S.event); B2.stations[list[0].s].lv = 1; assert.equal(FF.grantEventTiers(S)[0].i, 0);
  S.hypeReadyAt = 0; FF.startHype(S, from + 2000); assert.equal(B2.hypes, 1); B2.stations[0].coach = true; FF.advance(S, 2000, from + 4000); assert(B2.hyped > 0 && B2.hyped === B2.earned);
  assert(FF.eventScore(S) >= 1 && FF.eventScore(S) < 12.001);
  B2.stations.forEach((x) => { x.lv = 5000; x.coach = true; }); B2.earned = B2.hyped = 1e300; B2.hypes = 99; FF.grantEventTiers(S); assert.equal(FF.eventScore(S), 12); assert.equal(S.cards['ev-winter'], 4);
}
// Kinds of money maker: the first seasons as always, then a new line-up every season, each new kind with its own athletes
assert.equal(FF.CARDS.length, 255); assert.equal(new Set(FF.CARDS.map((c) => c.name)).size, 255); assert.equal(Object.keys(FF.KIND).length, 32);
for (let L = 0; L < 5; L++) assert.deepEqual(FF.lineup(L), FF.STATIONS.map((x) => x.id));
for (let L = 1; L < 150; L++) { const now = FF.lineup(L), was = FF.lineup(L - 1), n0 = FF.stationCount(L);
  assert.equal(new Set(now).size, 8); now.forEach((id, k) => { assert(FF.KIND[id].place === k && FF.KIND[id].from <= L);
    if (k < n0 && FF.KINDS[k].filter((x) => x.from < L).length > 1) assert(id !== was[k], `level ${L + 1} place ${k} changes`); });
  for (const x of FF.joining(L)) assert(now.includes(x.id), `${x.id} plays in the season it joins`); assert(FF.joining(L).length < 2); assert.equal(FF.joining(L).length, L >= 5 && L <= 51 && L % 2 ? 1 : 0); }
for (const x of Object.values(FF.KIND)) { const who = FF.CARDS.filter((c) => c.station === x.id); assert.equal(who.length, x.from ? 5 : 10); for (let q = 0; q < 5; q++) assert(who.some((c) => c.sport === q)); assert(who.every((c) => FF.openAt(c) === x.from)); }
for (let x = 103; x < 160; x++) for (const L of [2, 9, 30, 70]) FF.eventLineup(x, L).forEach((id, k) => assert(FF.KIND[id].place === k && FF.KIND[id].from <= L));
{ const B0 = { L: 5 }, k = FF.itemsOf(B0).indexOf('lemonade'); assert(k === 1); // a quicker run pays less, so it earns the same over time
  assert(Math.abs(FF.bProfit(B0, k, 1, null) / FF.runTime(B0, k) - FF.profitAt(5, k, 1, null, FF.pricesFor(B0).tier[k]) / FF.STATIONS[k].time) < 1e-6 * FF.bProfit(B0, k, 1, null));
  const who = FF.CARDS.find((c) => c.station === 'lemonade'), Q = FF.newGame(0); Q.cards = { [who.id]: 1 };
  assert(FF.boardMults(Q, FF.newBoard(5)).snacks > 1); assert.equal(FF.boardMults(Q, FF.newBoard(4)).snacks, 1); }
// Athletes can only be found, bought and signed from their season on
for (const L of [0, 9, 14, 40]) for (let i = 0; i < 200; i++) assert(FF.rollCards('big', rnd, 0, L).every((id) => FF.openAt(FF.CARD[id]) <= L));
S = FF.newGame(0); S.fame = 9999; const lemon = FF.CARDS.find((c) => c.station === 'lemonade').id; S.level = 4; assert(!FF.scout(S, lemon)); S.level = 5; assert(FF.scout(S, lemon));
for (let x = 1; x < 99; x++) assert(FF.dealsFor(x, 4).every((q) => FF.CARD[q.id].fast ? FF.openAt(FF.CARD[q.id]) <= 4 : !FF.openAt(FF.CARD[q.id])));
assert.equal(FF.eventStar(102), 'ev-worldcup'); assert.equal(FF.eventStar(104), 'ev-rivalry'); assert.equal(FF.eventStar(105), 'ev-allstar-2'); assert.equal(FF.eventStar(125), 'ev-allstar-2');
for (let x = 90; x < 160; x++) assert(FF.CARD[FF.eventStar(x)].special);

// ⚡ Speed: speedsters and Fast Lanes make runs quicker (never more than SPEED_MAX), they pay as much a run, so they earn more often
{ const Q = FF.newGame(0), B0 = Q.main, sp0 = FF.CARDS.find((c) => c.fast && c.spot === 0), all = FF.CARDS.find((c) => c.fast && c.spot == null);
  assert.equal(FF.runTime(B0, 0, Q), 1); assert.equal(FF.awayRate(Q, B0), 0);
  Q.cards[sp0.id] = 3; // level 2
  assert(Math.abs(FF.runTime(B0, 0, Q) - 1 / 1.1) < 1e-12); assert.equal(FF.runTime(B0, 1, Q), FF.STATIONS[1].time, 'only its own spot');
  assert.equal(FF.cardMults(Q.cards, 0).tickets, 1, 'speedsters add no coins');
  Q.perks.speed = 2; assert(Math.abs(FF.runTime(B0, 1, Q) - FF.STATIONS[1].time / 1.2) < 1e-12, 'Fast Lanes: every money maker');
  Q.cards[all.id] = 1; assert(Math.abs(FF.speedMults(Q)[0] - (1 + 0.1 + 0.2 + 0.04)) < 1e-12);
  Q.cards[sp0.id] = 999; Q.cards[all.id] = 300; Q.perks.speed = 10; assert.equal(FF.speedMults(Q)[0], FF.SPEED_MAX, 'capped');
  // a coached money maker earns as many times more as it's faster
  const P = FF.newGame(0), R = FF.newGame(0); for (const X of [P, R]) { X.main.stations[0].coach = true; X.main.stations[0].run = true; }
  R.cards[sp0.id] = 3; FF.advance(P, 60000, 60000); FF.advance(R, 60000, 60000); assert.equal(P.main.earned, 60); assert.equal(R.main.earned, 66);
  assert(Math.abs(FF.awayRate(R, R.main) / FF.awayRate(P, P.main) - 1.1) < 1e-9);
  // never in boxes; signed with Fame once their spot is open
  for (let i = 0; i < 300; i++) assert(FF.rollCards('big', rnd, 0, 80).every((id) => !FF.CARD[id].fast));
  const late = FF.CARDS.find((c) => c.fast && c.spot === 7); Q.fame = 9999; Q.level = 9; assert(!FF.scout(Q, late.id)); Q.level = 10; assert(FF.scout(Q, late.id));
  const F = FF.newGame(0); F.fame = 15; assert(FF.buyPerk(F, 'speed') && FF.perkPrice(F, 'speed') === 45 && FF.speedMults(F)[3] === 1.1); }

// Prices are in a sensible order: each money maker costs a lot more to open than the one before, its coach more than opening it
// and less than the next one, and from level 5 on the last task isn't one long wait on its own (tune.js check plays them)
for (let L = 2; L < FF.TUNED + 20; L++) { const Q = { L }, p = FF.pricesFor(Q), n = FF.stationCount(L), open = (k) => FF.bCost(Q, k, 0, 1), coach = (k) => FF.coachCost(L, k, p.coach[k]);
  for (let k = 0; k < n; k++) { assert(coach(k) > 4 * open(k), `L${L + 1} coach ${k} costs more than opening it`);
    if (k) { assert(open(k) > 20 * open(k - 1), `L${L + 1} ${k} costs much more than ${k - 1}`); assert(open(k) > 5 * coach(k - 1), `L${L + 1} coach ${k - 1} comes before ${k}`); } }
  if (L >= FF.FIT_FROM) { const t = FF.tasksFor(L), last = t.map((x) => x.t).lastIndexOf('coach'); assert(t.length - 1 - last >= 2, `L${L + 1} several things to do after the last coach`);
    const best = {}; for (const q of t) if (q.t === 'level') { assert(!(best[q.s] >= q.n)); best[q.s] = q.n; } } }
// Seasons are sized a little to the team: a stronger one is still quicker, and athletes added on the way count in full
{ const sum = (S) => FF.bProfit(S.main, 7, 1, FF.boardMults(S, S.main)) / FF.runTime(S.main, 7, S), make = (copies, L = 20) => { const Q = FF.newGame(0); for (const c of FF.CARDS) if (copies && !c.special) Q.cards[c.id] = copies; Q.level = L; Q.main = FF.newSeason(Q, L); return Q; };
  // twice the boost always starts with about 1.3 times the coins, however strong the team is
  let was = 0; for (const copies of [3, 10, 28, 66, 120]) { const now = sum(make(copies, 30)); assert(now > was * 1.1, 'copies ' + copies); was = now; }
  const team = make(3), before = sum(team), m = FF.boardMults(team, team.main).world; team.cards['ev-winter'] = 1; assert(Math.abs(sum(team) / before - (m + 0.3) / m) < 1e-6); assert(!FF.newSeason(team, 3).fit); }
// A season being played at the old prices moves over: same money makers, coins worth as many upgrades as before
{ const Q = FF.newGame(0); Q.level = 11; Q.main = FF.newBoard(11); Q.main.stations[0].lv = 101; Q.main.stations[1] = { lv: 20, prog: 0, run: false, coach: true }; Q.main.coins = 60 * 2380000 * 100 * 7; Q.main.claimed = [true];
  const M = FF.migrate(JSON.parse(JSON.stringify(Q))), c = M.main.coins; assert.equal(M.main.stations[1].lv, 20); assert.equal(M.main.claimed.length, 0); assert.equal(M.main.p, FF.PRICES);
  assert(Math.abs(c / FF.bCost(M.main, 1, 0, 1) - 7) < 1e-6); assert.equal(FF.migrate(M).main.coins, c, 'only once');
  const E = FF.newGame(0); E.level = 2; E.main = FF.newBoard(2); E.main.coins = 5; E.main.claimed = [true]; assert.equal(FF.migrate(E).main.coins, 5); assert(E.main.claimed[0]); }

// One from before athletes added up (PRICES 2) goes on where it was, sized again, with a free athlete for each new kind
{ const Q = FF.newGame(0); Q.level = 11; Q.cards = { bb7: 1, fb7: 1 }; Q.main = FF.newSeason(Q, 11); Object.assign(Q.main, { p: 2, coins: 77, earned: 99, claimed: [true], fit: [9, 9, 9, 9, 9, 9, 9, 9] }); Q.main.stations[0].lv = 40;
  FF.ensureEvent(Q, FF.eventInfo(FF.CHALLENGES_FROM).startsAt + 1); Q.event.board.size = Q.event.board.size.map(() => 1e9);
  const M = FF.migrate(JSON.parse(JSON.stringify(Q))); assert.equal(M.main.p, 3); assert.deepEqual([M.main.coins, M.main.earned, M.main.claimed[0], M.main.stations[0].lv], [77, 99, true, 40]);
  assert.deepEqual(M.main.fit, FF.newSeason(M, 11).fit); assert(M.event.board.size.every((x) => x < 50)); assert.equal(M.cards.bb7, 1); for (const id of ['lemonade', 'funrun', 'parking', 'radio']) assert(FF.CARDS.some((c) => c.station === id && M.cards[c.id]), id);
  assert.equal(JSON.stringify(FF.migrate(JSON.parse(JSON.stringify(M)))), JSON.stringify(M), 'only once'); }

// Which save is further along
const a = FF.newGame(0), b = FF.newGame(0); b.level = 2;
assert.equal(FF.further(a, b), b); a.level = 2; a.lifetime = 9; assert.equal(FF.further(a, b), a);
// Old saves move over
const old = { v: 1, level: 3, coins: 5, earned: 9, claimed: [true], stations: [{ lv: 4, prog: 0, run: false, coach: true }], gems: 10, trophies: 3, cards: { hank: 2 }, boxes: { locker: 0, big: 1 } };
const m = FF.migrate(old); assert.equal(m.v, 2); assert.equal(m.level, 3); assert.equal(m.main.stations[0].lv, 4); assert.equal(m.gems, 20); assert.equal(m.trophies, 3);

assert.equal(FF.fmt(1234), '1.23K'); assert.equal(FF.fmt(4.5e12), '4.5T'); assert.equal(FF.fmt(1e15), '1AA'); assert.equal(FF.fmt(2.3e18), '2.3AB'); assert.equal(FF.fmt(1e93), '1BA'); assert.equal(FF.fmt(1.5e300), '1.5DR'); assert.equal(FF.fmt(5), '5'); assert.equal(FF.fmt(2.5e9), '2.5B');
console.log('franchise-frenzy engine: all tests passed');
