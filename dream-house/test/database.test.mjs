// Tests stats/supabase/bricks.sql and dream-house/supabase/my_house*.sql in PGlite, with small stand-ins for the other tables:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/dream-house/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, sql = (f) => fs.readFileSync(root + f, 'utf8');
const D = await import(root + 'dream-house/data.js'), P = await import(root + 'dream-house/prices.js'), { sql: made } = await import(root + 'dream-house/test/make-prices.mjs');
assert.equal(sql('dream-house/supabase/my_house_prices.sql'), made, 'run make-prices.mjs');
const db = new PGlite(), q = async (s, p) => (await db.query(s, p)).rows, one = async (s, p) => Object.values((await q(s, p))[0])[0];
const id = (n) => `${n}0000000-0000-0000-0000-000000000000`, [A, B, C, Z] = [1, 2, 3, 4].map(id), as = (u) => db.exec(`select set_config('test.uid', '${u || ''}', false)`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema extensions;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create function extensions.gen_random_bytes(n int) returns bytea language sql as $$ select decode(substr(md5(random()::text), 1, n * 2), 'hex') $$;
create table pinochle_players (id uuid primary key, name text, avatar jsonb, hidden boolean default false);
create function jg_am_owner() returns boolean language sql stable as $$ select auth.uid() = '${A}'::uuid $$;
create table jg_friends (a uuid, b uuid, status text);
create table jg_medal_defs (id text primary key, tier int); create table jg_medals (player_id uuid, medal text, earned_at timestamptz default now(), early boolean default false, primary key (player_id, medal));
create table yaniv_games (id text primary key, players int, started_at timestamptz, ended_at timestamptz); create table yaniv_game_players (game_id text, seat int, player_id uuid, name text, place int);
create table pinochle_games (id text primary key, winner_team int, started_at timestamptz, ended_at timestamptz); create table pinochle_game_players (game_id text, seat int, team int, player_id uuid);
create table echo_cave_games (id text primary key, won boolean, players int, started_at timestamptz, ended_at timestamptz); create table echo_cave_game_players (game_id text, seat int, player_id uuid);
create table brain_wager_games (id text primary key, players int, started_at timestamptz, ended_at timestamptz); create table brain_wager_game_players (game_id text, player_id uuid, place int);
create table dogdoku_results (id text, player_id uuid, level int, won boolean, seconds int, counted boolean); create table letter_dash_solo (id text, player_id uuid, score int);
create table daily_fours_progress (player_id uuid primary key, days jsonb not null default '{}');
create table jg_async_games (id uuid primary key default gen_random_uuid(), game text, players uuid[], status text default 'active', state jsonb, winners uuid[]);
insert into pinochle_players (id, name) values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cal'), ('${Z}', 'Zed'); insert into jg_friends values ('${A}', '${B}', 'friends'), ('${C}', '${A}', 'asked');
insert into jg_medal_defs values ('m1', 1), ('m2', 2), ('m3', 3), ('m4', 4);`);
await db.exec(sql('dream-house/supabase/dream_house.sql'));
// Zed had a house before Bricks
const old = D.clean({ ...D.newHouse(() => 0), rooms: [D.makeRoom(0, 'bedroom', 'unicorn'), D.makeRoom(4, 'party', 'disco')] });
await as(Z); await one('select dream_house_save($1, 0)', [old]);
for (let i = 0; i < 2; i++) for (const f of ['stats/supabase/bricks.sql', 'dream-house/supabase/my_house_prices.sql', 'dream-house/supabase/my_house.sql']) await db.exec(sql(f));
// ---- earning
const bricks = () => one('select jg_bricks()'), game = async (t, g, rows, secs = 300) => { await db.exec('begin'); const cols = Object.keys(g), pc = Object.keys(rows[0]); await db.query(`insert into ${t}_games (${cols}, started_at, ended_at) values (${cols.map((_, i) => '$' + (i + 1))}, now() - interval '${secs} s', now())`, Object.values(g)); for (const r of rows) await db.query(`insert into ${t}_game_players (game_id, ${pc}) values ('${g.id}', ${pc.map((_, i) => '$' + (i + 1))})`, Object.values(r)); await db.exec('commit'); };
await as(A); let w = await one('select jg_bricks(true)'); assert.deepEqual([w.balance, w.new, w.visit, w.today, w.cap], [305, true, 5, 5, 60]); w = await one('select jg_bricks(true)'); assert.deepEqual([w.balance, w.new, w.visit], [305, false, 0], 'a visit pays once a day');
await game('yaniv', { id: 'y1', players: 3 }, [{ player_id: A, place: 1 }, { player_id: B, place: 2 }, { player_id: null, place: 3 }]); assert.equal((await bricks()).balance, 315);
await as(B); assert.equal((await bricks()).balance, 305, 'the gift and a finished game'); await as(A);
await game('yaniv', { id: 'y2', players: 2 }, [{ player_id: A, place: 1 }], 20); assert.equal((await bricks()).balance, 315, 'too short to count');
await game('brain_wager', { id: 'b1', players: 1 }, [{ player_id: A, place: 1 }]); assert.equal((await bricks()).balance, 320, 'nobody to beat');
await game('pinochle', { id: 'p1', winner_team: 1 }, [{ player_id: A, team: 1 }, { player_id: B, team: 0 }]); assert.equal((await bricks()).balance, 330); await game('echo_cave', { id: 'e1', won: true, players: 3 }, [{ player_id: A }]); assert.equal((await bricks()).balance, 340);
await q('insert into dogdoku_results values ($1, $2, 3, true, 60, true), ($3, $2, 3, true, 5, true), ($4, $2, 3, false, 60, true)', ['d1', A, 'd2', 'd3']); assert.equal((await bricks()).balance, 345);
await q(`insert into daily_fours_progress values ($1, '{"3": 1}')`, [A]); assert.equal((await bricks()).balance, 360); await q(`update daily_fours_progress set days = '{"3": 1}' where player_id = $1`, [A]); assert.equal((await bricks()).balance, 360, 'a day pays once');
await q(`insert into jg_async_games (game, players, state) values ('cryptograms', $1, '{"r": [1, 2, 3]}')`, [[A, B]]); await q(`update jg_async_games set status = 'done', winners = $1`, [[B]]); w = await bricks(); assert.deepEqual([w.balance, w.today], [360, 60], 'stops at the limit'); await as(B); assert.equal((await bricks()).balance, 320); await as(A);
await q(`insert into jg_medals (player_id, medal, early) values ($1, 'm1', false), ($1, 'm4', false), ($1, 'm3', true)`, [A]); w = await bricks(); assert.deepEqual([w.balance, w.today], [405, 60], 'medals are on top, early ones don’t pay');
for (let i = 0; i < 30; i++) await game('yaniv', { id: 'z' + i, players: 2 }, [{ player_id: A, place: 1 }]); assert.equal((await bricks()).balance, 405);
const l = await one('select jg_bricks(false, true)'); assert.equal(l.log.reduce((a, x) => a + x.n, 0), 405); assert.equal(l.rules.cap, 60);
await db.exec(`update jg_brick_log set day = day - 100 where kind = 'game'; select jg_brick_tidy()`); assert.ok(await one(`select n from jg_brick_days where kind = 'game'`) > 0); assert.equal((await bricks()).balance, 405);
// ---- buying and saving
await as(C); let r = await one('select my_house_load()'); assert.deepEqual([r.house, r.own.rooms, r.own.started, r.bricks.balance], [null, 1, false, 305]);
r = await one(`select my_house_start('bedroom')`); await one(`select my_house_start('kitchen')`); r = await one('select my_house_load()'); assert.deepEqual(r.own.things, Object.fromEntries(P.STARTERS.bedroom.map((t) => [t[0], 1])), 'the free room comes once');
let h = { ...D.newHouse(), rooms: [P.starterRoom(4, 'bedroom', D.wallY)] }; const save = (x, rev) => one('select my_house_save($1, $2)', [x, rev]); r = await save(h, 0); assert.equal(r.rev, 1);
const more = structuredClone(h); more.rooms[0].things.push({ k: 'unicorn', x: 0, z: 0, r: 0, c: D.THINGS.unicorn[5] }); assert.equal((await save(more, 1)).short, true, 'can’t save what isn’t owned');
await assert.rejects(one(`select my_house_buy('{"unicorn": 1}', 'order-0001')`), /not enough/); await assert.rejects(one(`select my_house_buy('{"nope": 1}', 'order-0002')`), /not for sale/); for (const bad of ['{"bed": -1}', '{"bed": 0}', '{"bed": 1.5}', '{}', '[]', '{"bed": 999}']) await assert.rejects(one('select my_house_buy($1, $2)', [bad, 'order-0003']), /bad order/);
r = await one(`select my_house_buy('{"chair": 2, "color:${D.colorNo('Gold')}": 1}', 'order-0004')`); const cost = P.costOf({ chair: 2, [`color:${D.colorNo('Gold')}`]: 1 }); assert.equal(r.bricks.balance, 305 - cost); r = await one(`select my_house_buy('{"chair": 2, "color:${D.colorNo('Gold')}": 1}', 'order-0004')`); assert.equal(r.bricks.balance, 305 - cost, 'sent twice, paid once'); assert.equal(r.own.things.chair, 2);
const gold = structuredClone(h); gold.rooms[0].things.push({ k: 'chair', x: 1, z: 1, r: 0, c: D.colorNo('Gold') }); r = await save(gold, 1); assert.equal(r.rev, 2); gold.rooms[0].things[0].c = D.colorNo('Rainbow'); assert.equal((await save(gold, 2)).short, true, 'paint has to be bought'); assert.equal((await save(h, 1)).stale, true);
const wall = structuredClone(h); wall.rooms[0].wall = ['galaxy', 1]; assert.equal((await save(wall, 2)).short, true); wall.rooms[0].wall = ['plain', 1]; wall.rooms[0].floor = 19; assert.equal((await save(wall, 2)).short, true); const two = structuredClone(h); two.rooms.push(D.emptyRoom(0, 'living', 'cozy')); assert.equal((await save(two, 2)).short, true, 'a second room costs');
for (const bad of [null, {}, { rooms: 5 }, { rooms: Array(10).fill(h.rooms[0]) }]) await assert.rejects(save(bad, 2), /bad house/);
await db.exec(`update jg_bricks set balance = 20000 where player_id = '${C}'`); r = await one(`select my_house_buy('{"room": 8}', 'order-0005')`); assert.equal(20000 - r.bricks.balance, P.ROOM_PRICES.slice(0, 9).reduce((a, b) => a + b)); await assert.rejects(one(`select my_house_buy('{"room": 1}', 'order-0006')`), /no more/);
// 🪜 the second floor
await db.exec(`update jg_bricks set balance = 30000 where player_id = '${C}'; update my_house_owned set rooms = 2 where owner = '${C}'`); const up = structuredClone(h); up.rooms.push(D.emptyRoom(13, 'living', 'cozy')); { const c = await one('select my_house_contents($1)', [up]); assert.equal(c.up, true); if (c.paints.length) await one('select my_house_buy($1, $2)', [Object.fromEntries(c.paints.map((p) => [p, 1])), 'order-0007']); }
const bal = async () => (await bricks()).balance; let b0 = await bal(); assert.equal((await save(up, 2)).short, true, 'upstairs has to be bought'); r = await one(`select my_house_buy('{"upstairs": 1}', 'order-0008')`); assert.deepEqual([r.own.up, r.own.rooms, b0 - r.bricks.balance], [true, 3, P.UPSTAIRS]); await assert.rejects(one(`select my_house_buy('{"upstairs": 1}', 'order-0009')`), /has upstairs/); assert.equal((await save(up, 2)).rev, 3);
b0 = await bal(); r = await one(`select my_house_buy('{"room": 1}', 'order-0010')`); assert.equal(b0 - r.bricks.balance, P.roomPrice({ rooms: 3, up: true })); r = await one(`select my_house_buy('{"room": 14}', 'order-0011')`).catch((e) => e.message); assert.match(String(r), /not enough/); await db.exec(`update jg_bricks set balance = 90000 where player_id = '${C}'`); b0 = await bal(); r = await one(`select my_house_buy('{"room": 14}', 'order-0012')`); assert.equal(r.own.rooms, 18); assert.equal(b0 - r.bricks.balance, P.ROOM_PRICES.slice(3).reduce((a, x) => a + x)); await assert.rejects(one(`select my_house_buy('{"room": 1}', 'order-0013')`), /no more/);
for (const at of [18, -1, 4, 'x']) await assert.rejects(save({ ...up, rooms: [up.rooms[0], { ...up.rooms[1], at }] }, 3), /bad house/);
// the shop and the page agree about every themed room
for (const type of Object.keys(D.ROOMS)) for (const th of Object.keys(D.THEMES)) { const rm = D.makeRoom(0, type, th), c = await one('select my_house_contents($1)', [{ rooms: [rm] }]), m = P.missing(rm, P.noStuff(), null); assert.deepEqual([...c.paints].sort(), Object.keys(m.items).filter((k) => k.includes(':')).sort(), type + th); assert.deepEqual(c.things, Object.fromEntries(Object.entries(m.items).filter(([k]) => !k.includes(':')))); }
// ---- houses from before
await as(Z); r = await one('select my_house_load()'); assert.equal(r.own.started, true); assert.equal(r.own.rooms, 2); assert.equal((await save(old, r.rev)).rev, 2, 'an old house is all theirs'); assert.equal((await one('select my_house_bring($1)', [old])).no, true);
await as(B); assert.equal((await one('select my_house_bring($1)', [up])).no, true, 'no second floor from a device'); r = await one('select my_house_bring($1)', [old]); assert.equal(r.own.rooms, 2); assert.equal((await save(old, 0)).rev, 1); assert.equal((await one('select my_house_bring($1)', [old])).no, true, 'only once');
// ---- visiting
await as(A); r = await one('select my_house_friends()'); assert.deepEqual(r.map((x) => x.name), ['Ben']); assert.equal((await one('select my_house_visit($1)', [B])).name, 'Ben'); assert.equal((await q('select my_house_visit($1) v', [C]))[0].v, null, 'only friends'); assert.equal(await one('select my_house_heart($1, true)', [B]), 1); assert.equal(await one('select my_house_heart($1, true)', [B]), 1); await assert.rejects(one('select my_house_heart($1, true)', [C]), /not friends/);
await as(B); await one('select my_house_open(false)'); await as(A); assert.deepEqual(await one('select my_house_friends()'), []); const ad = await one('select jg_bricks_admin()'); assert.ok(ad.wallets === 4 && ad.top.length && ad.days.length); await as(B); assert.equal(await one('select jg_bricks_admin()'), null);
await as(''); await assert.rejects(one('select my_house_load()'), /not signed in/); assert.equal(await one('select jg_bricks(true)'), null);
await db.exec(sql('dream-house/supabase/my_house_switch.sql'));
const can = (await q(`select p.proname from pg_proc p where pronamespace = 'public'::regnamespace and (proname like 'my_house%' or proname like 'jg_%brick%' or proname = 'dream_house_save') and has_function_privilege('authenticated', p.oid, 'execute') order by 1`)).map((x) => x.proname); assert.deepEqual(can, ['jg_bricks', 'jg_bricks_admin', 'my_house_bring', 'my_house_buy', 'my_house_friends', 'my_house_heart', 'my_house_load', 'my_house_open', 'my_house_save', 'my_house_start', 'my_house_visit']);
assert.equal((await q(`select 1 from pg_proc p where pronamespace = 'public'::regnamespace and (proname like 'my_house%' or proname like 'jg_%brick%') and has_function_privilege('anon', p.oid, 'execute')`)).length, 0);
console.log('OK');
