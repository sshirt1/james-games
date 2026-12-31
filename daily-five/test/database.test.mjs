// Tests supabase/daily_five.sql with the real medals.sql, async_games.sql and bricks.sql in PGlite, with small stand-ins for the accounts.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/daily-five/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname, E = await import(root + 'engine.js'), db = new PGlite();
const id = (c) => `00000000-0000-0000-0000-00000000000${c}`, A = id('a'), B = id('b'), C = id('c');
const one = async (sql, p) => Object.values((await db.query(sql, p)).rows[0] || {})[0], as = (u) => db.exec(`set test.uid = '${u}'`), file = (f) => fs.readFileSync(root + f, 'utf8');
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create function jg_is_friend(p uuid, q uuid) returns boolean language sql as $$ select p = any (array['${A}', '${B}']::uuid[]) and q = any (array['${A}', '${B}']::uuid[]) $$;
create function jg_can_see(p uuid) returns boolean language sql as $$ select p = auth.uid() or public.jg_is_friend(p, auth.uid()) $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$; create function jg_am_owner() returns boolean language sql as $$ select false $$;
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cat');`);
await db.exec(file('../stats/supabase/async_games.sql')); await db.exec(file('../stats/supabase/medals.sql')); await db.exec(file('supabase/daily_five.sql')); await db.exec(file('supabase/daily_five.sql'));
const defs = () => one(`select jsonb_agg(to_jsonb(d) order by id) from jg_medal_defs d where game = 'dailyfive'`), before = await defs(); assert.equal(before.length, 11); await db.exec(file('../stats/supabase/medals.sql')); assert.deepEqual(await defs(), before);
await db.exec(`create table daily_fours_progress (player_id uuid primary key, days jsonb not null default '{}')`); await db.exec(file('../stats/supabase/bricks.sql'));
const day = (n) => db.exec(`create or replace function daily_five_today() returns int language sql stable as $$ select ${n} $$`), u = new Date();
assert.equal(Math.max(1, await one('select daily_five_today()')), E.dayNumber(new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate())));
const save = (x) => one('select daily_five_save($1)', [JSON.stringify({ days: {}, cur: null, ...x })]), bad = (x) => assert.rejects(save(x));
await day(1); await as(''); await bad({}); await as(A); assert.deepEqual(await one('select daily_five_load()'), { days: {}, cur: null });
await bad({ days: [] }); await bad({ cur: { n: 1, tries: ['TRAIN'] } }); await bad({ cur: { n: 1, tries: Array(7).fill('train') } }); await bad({ cur: { n: 'x', tries: [] } }); await bad({ cur: { n: 1 } });
let r = await save({ days: { 1: 3, 9: 1, x: 1, 2: 8 }, cur: { n: 1, tries: ['train', 'giant'], junk: 1 } }); assert.deepEqual(r, { days: { 1: 3 }, cur: { n: 1, tries: ['train', 'giant'] } });
r = await save({ days: { 1: 1 }, cur: { n: 1, tries: ['train'] } }); assert.equal(r.days[1], 3); assert.equal(r.cur.tries.length, 2);
const bricks = () => one(`select coalesce(jsonb_object_agg(ref, n), '{}') from jg_brick_log where player_id = $1 and kind = 'daily'`, [A]); assert.deepEqual(await bricks(), { 'd5:1': 15 });
await db.query(`insert into daily_fours_progress values ($1, '{"1": 0, "2": -1}')`, [A]); assert.deepEqual(await bricks(), { 'd5:1': 15, 'd:1': 15, 'd:2': 5 });
const days = { 1: 3 }; for (const [n, v] of [[2, 4], [3, 2], [4, 7], [5, 5]]) { await day(n); days[n] = v; r = await save({ days }); assert.deepEqual(r.days, days); }
const row = (await one('select daily_five_leaderboard()'))[0], st = E.stats(days, 5); assert.deepEqual(row, { id: A, name: 'Ann', games: 5, wins: 4, winPct: 80, avg: '4.20', bestStreak: 3, quick: 2 }); assert.equal(st.best, 3); assert.equal(st.avg.toFixed(2), row.avg); assert.equal((await bricks())['d5:4'], 5);
assert.deepEqual((await db.query('select medal from jg_medals where player_id = $1 order by 1', [A])).rows.map((x) => x.medal), ['dailyfive.bestStreak.3', 'dailyfive.quick.1', 'dailyfive.wins.1']);
assert.equal((await one('select jg_trophies()')).daily_five_leaderboard.avg, undefined);
// the day's numbers, guests, and comparing
const of = (n) => one('select daily_five_day($1)', [n]), G = (i) => `00000000-0000-0000-0000-0000000001${i}`, guest = (i, n, v) => one('select daily_five_guest($1, $2, $3)', [G(i), n, v]);
await as(B); await save({ days: { 5: 3 } }); assert.deepEqual(await of(5), { played: 2, solved: 2, avg: 4, mine: 3 });
await as(''); await guest(10, 5, 7); await guest(10, 5, 7); await guest(11, 5, 1); await guest(12, 5, 8); assert.deepEqual(await of(5), { played: 4, solved: 3, avg: 4, mine: null }); await one('select daily_five_guest_undo($1)', [G(11)]); assert.equal((await of(5)).played, 3);
await day(12); await guest(13, 12, 2); assert.deepEqual(await of(5), { played: 3, solved: 2, avg: 5, mine: null }); assert.deepEqual(await of(50), { played: 0, solved: 0, avg: null, mine: null });
await as(C); await save({ days: { 12: 4 } }); let c = await one('select daily_five_compare()'); assert.deepEqual(c.people.map((p) => p.name), ['Cat']); assert.equal(c.site, null);
await as(A); c = await one('select daily_five_compare()'); assert.deepEqual(c.people.map((p) => [p.name, p.games, p.avg]), [['Ben', 1, 3], ['Ann', 5, 4.2]]);
// 📬 a challenge: nothing about the other's results leaves the database until both have finished
const W = ['plant', 'crane', 'mouse', 'tiger', 'house'], json = JSON.stringify, make = () => one('select jg_async_create($1, $2, $3, $4, $5)', ['daily-five', '🖐️ Daily Five', [A, B], B, json({ v: 1, w: W, c: [0, 0] })]);
const duel = (g, n = null, t = null, ms = null) => one('select daily_five_duel($1, $2, $3, $4)', [g, n, t && json(t), ms]);
let g = (await make()).id; await as(C); await assert.rejects(duel(g)); await as(B); let d = await duel(g); assert.deepEqual(d.mine, []); assert.equal(d.game.turn, B);
await as(A); d = await duel(g, 0, []); assert.equal(d.mine.length, 1); d = await duel(g, 0, ['train', 'giant'], 900); assert.equal(d.mine[0].t, undefined); d = await duel(g, 0, ['train'], 900); assert.equal(d.mine[0].g.length, 2); d = await duel(g, 0, ['stone', 'plant'], 5); assert.equal(d.mine[0].g[0], 'train');
d = await duel(g, 1, []); assert.equal(d.mine.length, 1); await assert.rejects(duel(g, 0, ['PLANT']));   // not before the first is done
d = await duel(g, 0, ['train', 'giant', 'plant'], 1); assert.equal(d.mine[0].n, 3); assert.equal(d.mine[0].t, 1); assert.deepEqual(d.game.state.c, [1, 0]); d = await duel(g, 0, ['plant'], 1); assert.equal(d.mine[0].n, 3);
await as(B); d = await duel(g); assert.deepEqual(d.mine, []); assert.ok(!json(d).includes('giant')); assert.deepEqual(d.game.state.c, [1, 0]);
assert.equal(await one(`select has_table_privilege('authenticated', 'daily_five_duels', 'select')`), false);
const playAll = async (f, miss) => { for (let n = f; n < 5; n++) { await duel(g, n, []); d = await duel(g, n, n === miss ? Array.from({ length: 6 }, () => 'zebra') : [W[n]], 1); } };
await playAll(0, 2); assert.equal(d.game.status, 'active'); assert.equal(d.game.turn, A); assert.equal(d.game.state.r, undefined); assert.equal(d.mine[2].n, 7);
await as(A); assert.ok(!json(await duel(g)).includes('zebra')); await playAll(1); assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.winners, [A]); assert.deepEqual(d.game.state.r.map((x) => x.map((y) => y.n)), [[3, 1], [1, 1], [1, 7], [1, 1], [1, 1]]); assert.equal(E.winner(d.game.state.r), 0); assert.equal(json(d.game.state.r).includes('"s"'), false);
assert.equal(await one(`select count(*)::int from jg_brick_log where kind in ('game', 'win') and ref like '%a:' || $1`, [g]), 3);
d = await duel(g, 4, ['house']); assert.equal(d.game.status, 'done');
// a tie on guesses goes to the quicker one, a full tie to both
g = (await make()).id; await as(A); await playAll(0); await as(B); await playAll(0); assert.deepEqual(d.game.winners, [A, B]);
// ending it: the other wins, and nothing more counts
g = (await make()).id; await as(A); d = await duel(g, 0, []); await one('select jg_async_move($1, $2, $3, null, null, true, $4, true)', [g, d.game.version, json({ ...d.game.state, quit: 0 }), [B]]); d = await duel(g, 0, ['plant'], 5); assert.equal(d.mine[0].t, undefined);
// 📏 rules: the database's marks, fits and close agree with engine.js, and a challenge plays by its rules (state.o)
const any = () => E.ANSWERS[Math.floor(Math.random() * E.ANSWERS.length)], pairs = Array.from({ length: 400 }, () => [any(), [any(), any()], any()]);
const sq = (await db.query(`select public.daily_five_marks(g, w)::text m, public.daily_five_fits(g, p, w) f, public.daily_five_close(g, p, w) c from jsonb_to_recordset($1) x (g text, p jsonb, w text)`, [json(pairs.map(([g, p, w]) => ({ g, p, w })))])).rows;
pairs.forEach(([g, p, w], i) => { assert.equal(sq[i].m, `{${E.marks(g, w).join(',')}}`); assert.equal(sq[i].f, E.fits(g, p, w)); assert.equal(sq[i].c, E.close(g, p, w)); });
assert.equal(await one(`select public.daily_five_close('fairy', '[]', 'hairy')`), true); assert.equal(await one(`select public.daily_five_close('fairy', '["fudge"]', 'hairy')`), false);
const R2 = ['hairy', 'plant', 'eject', 'tiger', 'house'], ruled = (o) => one('select jg_async_create($1, $2, $3, $4, $5)', ['daily-five', '🖐️ Daily Five', [A, B], B, json({ v: 1, w: R2, c: [0, 0], o })]);
g = (await ruled({ s: true, c: true })).id; await as(A); d = await duel(g, 0, []); d = await duel(g, 0, ['fairy'], 5); assert.equal(d.mine[0].n, 1); assert.equal(d.mine[0].k, true); assert.deepEqual(d.game.state.c, [1, 0]);
d = await duel(g, 1, []); d = await duel(g, 1, ['train'], 5); await assert.rejects(duel(g, 1, ['train', 'giant'], 5), /fit/); await assert.rejects(duel(g, 1, ['train', 'slant', 'plant'], 5)); d = await duel(g, 1, ['train', 'slant'], 5); assert.equal(d.mine[1].n, 2); assert.equal(d.mine[1].k, true);   // SLANT was already close
d = await duel(g, 2, []); await assert.rejects(duel(g, 2, ['eject', 'tiger'], 5)); d = await duel(g, 2, ['fudge'], 5); await assert.rejects(duel(g, 2, ['fudge', 'fairy'], 5), /fit/);   // solved before the end; F is gray
g = (await ruled({ c: true })).id; await as(A); d = await duel(g, 0, []); d = await duel(g, 0, ['fudge', 'fairy'], 5); assert.equal(d.mine[0].t, undefined); d = await duel(g, 0, ['fudge', 'fairy', 'dairy'], 5); assert.equal(d.mine[0].t, undefined);
d = await duel(g, 0, ['fudge', 'fairy', 'dairy', 'hairy'], 5); assert.equal(d.mine[0].n, 4); assert.equal(d.mine[0].k, undefined);
g = (await ruled({ c: true })).id; d = await duel(g, 0, []); d = await duel(g, 0, ['train', 'dairy'], 5); assert.equal(d.mine[0].n, 2); assert.equal(d.mine[0].k, true);
g = (await make()).id; d = await duel(g, 0, []); d = await duel(g, 0, ['plank', 'stone'], 5); assert.equal(d.mine[0].t, undefined);   // no rules: one off is just a guess
assert.equal(fs.readFileSync(root + 'supabase/daily_five.sql', 'utf8').includes(file('supabase/daily_five_rules.sql').split('\n-- ---- copied from daily_five.sql\n')[1].trim()), true);
for (const f of ['daily_five_leaderboard_all()', 'daily_five_today()']) assert.equal(await one(`select has_function_privilege('authenticated', '${f}', 'execute')`), false);
for (const f of ['daily_five_save(jsonb)', 'daily_five_duel(uuid,int,jsonb,int)', 'daily_five_compare()']) assert.equal(await one(`select has_function_privilege('anon', '${f}', 'execute')`), false);
console.log('ok: database');
