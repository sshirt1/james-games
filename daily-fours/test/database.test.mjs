// Tests supabase/daily_fours.sql with the real medals.sql in PGlite, with small stand-ins for the accounts. From a folder with PGlite:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/daily-fours/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname, E = await import(root + 'engine.js'), db = new PGlite();
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const one = async (sql, p) => Object.values((await db.query(sql, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create function jg_can_see(p uuid) returns boolean language sql as $$ select p = auth.uid() $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$;
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');`);
const sql = fs.readFileSync(root + 'supabase/daily_fours.sql', 'utf8'), med = fs.readFileSync(root + '../stats/supabase/medals.sql', 'utf8');
await db.exec(med); await db.exec(sql); await db.exec(sql);
const defs = () => one(`select jsonb_agg(to_jsonb(d) order by id) from jg_medal_defs d where game = 'dailyfours'`);
const before = await defs(); assert.equal(before.length, 13); await db.exec(med); assert.deepEqual(await defs(), before);   // both files agree
const day = async (n) => db.exec(`create or replace function daily_fours_today() returns int language sql stable as $$ select ${n} $$`);
const real = await one('select daily_fours_today()'), u = new Date(); assert.equal(Math.max(1, real), E.dayNumber(new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate())));
const save = (x) => one('select daily_fours_save($1)', [JSON.stringify({ days: {}, old: {}, cur: null, past: null, ...x })]);
const bad = (x) => assert.rejects(save(x)), row = async () => (await one('select daily_fours_leaderboard()'))[0];
await day(1); await as(''); await bad({}); await as(A);
assert.deepEqual(await one('select daily_fours_load()'), { days: {}, old: {}, cur: null, past: null });
await bad({ days: [] }); await bad({ cur: { n: 'x', tries: [] } }); await bad({ cur: { n: 1 } }); await bad({ cur: { n: 1, tries: Array(8).fill([]) } }); await bad({ past: 5 });
// a day's first result stays; junk and days to come are left out
let r = await save({ days: { 1: 2, 9: 0, x: 1, 2: 7 }, cur: { n: 1, tries: [['A'], ['B']] } }); assert.deepEqual(r.days, { 1: 2 });
r = await save({ days: { 1: 0 }, cur: { n: 1, tries: [['A']] } }); assert.deepEqual(r.days, { 1: 2 }); assert.equal(r.cur.tries.length, 2);
r = await save({}); assert.equal(r.cur.n, 1); r = await save({ cur: { n: 2, tries: [] } }); assert.equal(r.cur.n, 2);
const medals = async () => (await db.query('select medal from jg_medals where player_id = $1 order by 1', [A])).rows.map((x) => x.medal);
assert.deepEqual(await medals(), ['dailyfours.wins.1']);
// streaks match the page's own sums, and the medals come at once
const days = { 1: 2 }; for (const [n, v] of [[2, 0], [3, 1], [4, -1], [5, 0], [6, 0], [7, 0], [8, 3], [10, 1]]) { await day(n); days[n] = v; r = await save({ days }); assert.deepEqual(r.days, days); assert.equal((await row()).bestStreak, E.streaks(days, n).best); }
assert.deepEqual(await row(), { id: A, name: 'Ann', games: 9, wins: 8, winPct: 88.9, bestStreak: 4, perfects: 4, caughtUp: 0 });
assert.deepEqual(await medals(), ['dailyfours.bestStreak.3', 'dailyfours.perfects.1', 'dailyfours.wins.1']);
// too late counts as a past puzzle; past puzzles keep the best
await day(20); r = await save({ days: { ...days, 15: 0, 17: 1 }, old: { 9: 3, 4: -1 } }); assert.deepEqual(r.old, { 15: 0, 9: 3, 4: -1 }); assert.equal(r.days[17], 1); assert.equal(r.days[15], undefined);
r = await save({ old: { 9: 1, 4: 2, 15: 3 } }); assert.deepEqual(r.old, { 15: 0, 9: 1, 4: 2 });
assert.deepEqual((await one('select daily_fours_load()')).old, r.old);
// everyone's numbers for a day
await as(B); await day(3); await save({ days: { 2: 1, 3: 0, 4: -1 } }); const dayOf = (n) => one('select daily_fours_day($1)', [n]);
assert.deepEqual(await dayOf(2), { played: 2, solved: 2, perfect: 1, mine: 1 }); assert.deepEqual(await dayOf(4), { played: 2, solved: 0, perfect: 0, mine: -1 }); assert.deepEqual(await dayOf(5), { played: 1, solved: 1, perfect: 1, mine: null }); assert.deepEqual(await dayOf(50), { played: 0, solved: 0, perfect: 0, mine: null });
await as(''); assert.deepEqual(await dayOf(3), { played: 2, solved: 2, perfect: 1, mine: null }); assert.equal(await one(`select has_function_privilege('anon', 'daily_fours_day(int)', 'execute')`), true);
// guests count too: once per ticket, not twice when they sign in, and old days are added up
const G = (i) => `00000000-0000-0000-0000-0000000001${i}`, guest = (i, n, v) => one('select daily_fours_guest($1, $2, $3)', [G(i), n, v]);
await guest(10, 3, 0); await guest(10, 3, 0); await guest(11, 3, 2); await guest(12, 3, -1); await guest(13, 9, 0); await guest(14, 3, 4); await guest(15, 0, 0);
assert.deepEqual(await dayOf(3), { played: 5, solved: 4, perfect: 2, mine: null });
await one('select daily_fours_guest_undo($1)', [G(11)]); assert.deepEqual(await dayOf(3), { played: 4, solved: 3, perfect: 2, mine: null });
await day(9); await guest(16, 9, 1); assert.deepEqual(await dayOf(3), { played: 4, solved: 3, perfect: 2, mine: null }); assert.equal(await one('select count(*)::int from daily_fours_guests'), 1);
await guest(17, 3, 0); assert.equal((await dayOf(3)).played, 4);   // too late
assert.equal(await one(`select has_function_privilege('anon', 'daily_fours_guest(uuid,int,int)', 'execute')`), true); assert.equal(await one(`select has_table_privilege('anon', 'daily_fours_guests', 'select')`), false);
// 👥 friends' results for a day: me and friends only, solved and fewest mistakes first, not for guests
const fr = (n) => one('select daily_fours_friends($1)', [n]);
await as(''); assert.equal(await fr(3), null); assert.equal(await one(`select has_function_privilege('anon', 'daily_fours_friends(int)', 'execute')`), false);
await as(A); assert.deepEqual(await fr(3), [{ id: A, name: 'Ann', v: 1, me: true }]); assert.deepEqual(await fr(99), []);
await db.exec(`create or replace function jg_can_see(p uuid) returns boolean language sql as $$ select true $$`);
assert.deepEqual(await fr(3), [{ id: B, name: 'Ben', v: 0, me: false }, { id: A, name: 'Ann', v: 1, me: true }]);
assert.deepEqual((await fr(4)).map((x) => [x.name, x.v]), [['Ben', -1], ['Ann', -1]].sort((a, b) => (a[0] === 'Ann' ? -1 : 1)));
await db.exec(`create or replace function jg_can_see(p uuid) returns boolean language sql as $$ select p = auth.uid() $$`);
await db.exec(`delete from daily_fours_progress where player_id = '${B}'; delete from jg_medals where player_id = '${B}'`); await day(20);
await as(B); assert.deepEqual((await one('select daily_fours_load()')).days, {}); assert.equal(await row(), undefined);
for (const f of ['daily_fours_leaderboard_all()', 'daily_fours_today()']) assert.equal(await one(`select has_function_privilege('authenticated', '${f}', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('anon', 'daily_fours_save(jsonb)', 'execute')`), false); assert.equal(await one(`select has_table_privilege('authenticated', 'daily_fours_progress', 'select')`), false);
console.log('ok: database');
