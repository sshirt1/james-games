// Tests stats/supabase/limits.sql (the free plan's limits, what each game adds, the 50% and 80% alerts) in PGlite.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/limits.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const [J, B] = 'ab'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
export const stubs = `create role anon; create role authenticated; create schema auth; create schema net; create schema cron; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table auth.sessions (user_id uuid, created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp);
create table storage.objects (bucket_id text, metadata jsonb);
create table cron.job_run_details (start_time timestamptz, command text, return_message text default '1 row');
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(a text) returns boolean language sql as $$ select true $$;
create table net.sent (body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.sent values (body); select 1::bigint $$;
create table jg_owners (player_id uuid primary key); insert into jg_owners values ('${J}');
create table pinochle_players (id uuid primary key, name text, created_at timestamptz default now()); insert into pinochle_players values ('${J}', 'James');
create table jg_usage (id bigserial, at timestamptz default now(), device text, kind text, game text, signed_in boolean default false, gid text, tz text);
create table jg_small_saves (game text, data jsonb); create table jg_async_games (game text, state jsonb);
create table echo_cave_games (id int, d text);
create table jg_feedback (id bigint generated always as identity, kind text, game text, message text, from_name text);`;
await db.exec(stubs);
for (const f of ['live', 'messages', 'limits', 'live', 'messages', 'limits']) await db.exec(sql(`stats/supabase/${f}.sql`));   // safe to run again

// each game's most at once; the old call without a game still works
await as('');
for (let i = 0; i < 6; i++) await one('select jg_live_ping($1, $2)', [`pageaaaaaa${i}`, i < 4 ? 'yaniv' : 'bingo']);
await one(`select jg_live_ping('pageoldoldold')`);
assert.deepEqual((await db.query('select game, n from jg_live_games order by game')).rows, [{ game: 'bingo', n: 2 }, { game: 'yaniv', n: 4 }]);
assert.equal(await one('select max(n) from jg_live_hours'), 7);
// messages and data sent, with and without the new number
await one(`select jg_messages_add('echo-cave', 600, 5000)`); await one(`select jg_messages_add('yaniv', 60)`); await one(`select jg_messages_add('dream-house', 0, 9000)`); await one(`select jg_messages_add('yaniv', 5, 999999999)`);
await db.exec(`insert into storage.objects values ('pics', '{"size": 1000000}'), ('misc', '{"size": 500}'); insert into jg_limit_projects values ('files', '^pics$', 'Photo Site'), ('table', '^cron\\.', 'Timer Project');
insert into cron.job_run_details select now() - interval '1 hour', 'select net.http_post(url := ''https://x/functions/v1/jg-push'')' from generate_series(1, 10);
insert into cron.job_run_details select now(), 'x /functions/v1/jg-push', '0 rows' from generate_series(1, 50); select jg_call_add() from generate_series(1, 20);
insert into jg_call_days select (now() at time zone 'UTC')::date - 1, 0;
insert into cron.job_run_details values (now(), 'delete from x'); insert into auth.sessions (user_id) values ('${J}'), ('${J}'), ('${B}'); insert into auth.sessions values ('${B}', now() - interval '99 days', now() - interval '99 days', null);
insert into jg_small_saves values ('cryptograms', '{"a": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}'), ('jam-room', '{}');
insert into jg_usage (device, kind, game, gid) values ('d1', 'start', 'echo-cave', 'g1'), ('d2', 'join', 'echo-cave', 'g1'), ('d1', 'start', 'yaniv', 'g2');`);
await as(J); const p = await one('select jg_limits_page()'), used = (k) => +p.limits[k].used;
assert.equal(used('live'), 7); assert.equal(used('messages'), 665); assert.equal(used('second'), 11.1); assert.equal(used('files'), 1000500);
assert.equal(used('sent'), 14000); assert.equal(used('people'), 2); assert.equal(used('functions'), 600); assert.ok(used('database') > 1e6);
assert.deepEqual(p.by.sent, { 'echo-cave': 5000, 'dream-house': 9000 }); assert.deepEqual(p.by.files, { 'p:Photo Site': 1000000, 's:Other files': 500 });
assert.deepEqual(p.by.functions, { 's:James Games timers': 300, 's:Alerts from people playing': 300 });   // empty checks aren't calls; 20 in 2 days
assert.deepEqual(p.by.people, { 's:James Games players': 1, 's:Other projects': 1 }); assert.deepEqual(p.online, { 'echo-cave': 1 });
const d = p.by.database; assert.ok(d['p:Timer Project'] > 0 && d['t:echo_cave_games'] >= 0 && d.cryptograms > d['jam-room'] && d['s:The database itself'] > 0 && !('t:jg_small_saves' in d));

// alerts: once at 50%, once at 80%, again only after it dropped well below
const told = async () => { await one('select jg_limits_check()'); return (await db.query('select message from jg_feedback order by id')).rows.map((r) => r.message); };
assert.deepEqual(await told(), []); assert.equal(await one('select count(*)::int from jg_limit_days'), 8);
const set = (n) => db.exec(`update jg_message_days set n = ${n} where game = 'yaniv'`);
await set(1000000); let m = await told(); assert.equal(m.length, 1); assert.match(m[0], /^🟡 50% of the limit for messages a month/);
assert.equal((await told()).length, 1);
await set(1700000); m = await told(); assert.equal(m.length, 2); assert.match(m[1], /^🔴 85%/);
await set(1580000); await told(); await set(1650000); assert.equal((await told()).length, 2);   // wobbling around 80% stays quiet
await set(100); await told(); await set(1100000); assert.equal((await told()).length, 3);
assert.equal(await one('select count(*)::int from net.sent'), 3);

// only owners
for (const who of ['', B]) { await as(who); await assert.rejects(one('select jg_limits_page()'), /not_owner/); }
for (const f of ['jg_limits_page()', 'jg_limits_check()', 'jg_limits_used()']) assert.equal(await one(`select has_function_privilege('anon', '${f}', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('anon', 'jg_live_ping(text,text)', 'execute') and has_function_privilege('anon', 'jg_messages_add(text,int,int)', 'execute')`), true);
console.log('all good');
