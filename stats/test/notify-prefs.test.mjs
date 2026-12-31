// Tests 🔔 notification choices (stats/supabase/notify_prefs.sql) in PGlite, with small stand-ins for the tables it reads:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/notify-prefs.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const id = (c) => `00000000-0000-0000-0000-0000000000${c}`;
const [A, B, C] = ['0a', '0b', '0c'].map(id);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const as = (u) => db.exec(`set test.uid = '${u}'`);

await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table pinochle_players (id uuid primary key, name text not null);
create table jg_push_subs (endpoint text primary key, player_id uuid not null references pinochle_players (id));
create table jg_brick_rules (key text primary key, n int not null);
insert into jg_brick_rules values ('friend_hours', 24);
create function jg_brick_rule(k text) returns int language sql stable as $$ select coalesce((select n from public.jg_brick_rules where key = k), 0) $$;
create table jg_brick_gifts (id uuid primary key default gen_random_uuid(), from_id uuid, to_id uuid, n int, created_at timestamptz not null default now(), collected_at timestamptz, pushed_at timestamptz);
create table daily_fours_progress (player_id uuid primary key, days jsonb not null default '{}');
create table daily_five_progress (player_id uuid primary key, days jsonb not null default '{}');
create table dogdoku_daily (player_id uuid, day int, primary key (player_id, day));`);
for (const [u, n] of [[A, 'Ann'], [B, 'Ben'], [C, 'Cal']]) await db.query('insert into pinochle_players values ($1, $2)', [u, n]);
for (let i = 0; i < 2; i++) await db.exec(sql('stats/supabase/notify_prefs.sql'));   // safe to run again

// ---- the page and the database list the same kinds
const page = sql('notifications/index.html');
const pageKinds = [...page.slice(page.indexOf('const KINDS'), page.indexOf('const HOURS')).matchAll(/\['([a-z_]+)', '/g)].map((m) => m[1]);
const dbKinds = Object.keys(await one('select jg_push_kinds()'));
assert.deepEqual([...pageKinds].sort(), [...dbKinds].sort(), 'KINDS in notifications/index.html match jg_push_kinds()');
assert.equal(new Set(pageKinds).size, pageKinds.length, 'no kind twice');
// every kind jg-push sends is one of them
const fn = sql('supabase/functions/jg-push/index.ts');
for (const k of ['turn', 'result', 'clock', 'invite', 'friend', 'group', 'night', 'night_soon', 'resume', 'gift', 'gift_end', 'daily']) assert.ok(fn.includes(`'${k}'`), `jg-push sends ${k}`);
assert.ok(fn.includes("'trivia_soon' : 'trivia'"), 'jg-push sends trivia and trivia_soon');

// ---- defaults, saving, who wants what
await as(A);
let p = await one('select jg_push_prefs_get()');
assert.equal(p.prefs.turn, true); assert.equal(p.prefs.daily, false); assert.equal(p.prefs.gift_end, false); assert.equal(p.hour, 8);
p = await one(`select jg_push_prefs_save('{"turn": false, "daily": true, "nope": true, "gift": "yes"}', 18, 'America/New_York')`);
assert.equal(p.prefs.turn, false); assert.equal(p.prefs.daily, true); assert.equal(p.prefs.gift, true, 'not a true/false: ignored'); assert.ok(!('nope' in p.prefs));
assert.equal(p.hour, 18); assert.equal(p.tz, 'America/New_York');
p = await one(`select jg_push_prefs_save('{"result": false}', null, 'Not/AZone')`);
assert.equal(p.prefs.turn, false, 'earlier choices stay'); assert.equal(p.prefs.result, false); assert.equal(p.hour, 18); assert.equal(p.tz, 'America/New_York', 'a made-up zone is ignored');
await assert.rejects(db.query(`select jg_push_prefs_save('{}', 24)`), /Bad hour/);
await as('');
await assert.rejects(db.query(`select jg_push_prefs_save('{"turn": true}')`), /Not signed in/);
assert.equal(await one('select jg_push_prefs_get()'), null, 'nothing when signed out');

const who = (ids, k) => one('select jg_push_who($1, $2)', [ids, k]);
assert.deepEqual(await who([A, B], 'turn'), [B], 'Ann switched turn off, Ben has the default');
assert.deepEqual((await who([A, B, B], 'invite')).sort(), [A, B]);
assert.deepEqual(await who([A, B], 'daily'), [A], 'daily is off unless switched on');
assert.deepEqual((await who([A, B], 'something_new')).sort(), [A, B], 'an unknown kind counts as on');

// ---- ⌛ gifts about to disappear
await db.exec(`insert into jg_push_subs values ('https://e/a', '${A}'), ('https://e/b', '${B}'), ('https://e/c', '${C}');`);
await as(B); await one(`select jg_push_prefs_save('{"gift_end": true}')`);
await as(C); await one(`select jg_push_prefs_save('{"gift_end": true}')`);
const gift = (to, hoursAgo, n = 5, collected = false) => db.query(`insert into jg_brick_gifts (from_id, to_id, n, created_at, collected_at) values ($1, $2, $3, now() - make_interval(mins => $4), ${collected ? 'now()' : 'null'})`, [A, to, n, Math.round(hoursAgo * 60)]);
await gift(B, 23.5); await gift(B, 23.2, 3);   // two from today, half an hour or less left: one buzz for 8
await gift(B, 2);                               // lots of time left
await gift(C, 23.5, 5, true);                   // already collected
await gift(A, 23.5);                            // Ann didn't ask
await gift(C, 23.97);                           // under 5 minutes left: too late to be useful
assert.equal(await one('select jg_push_extra_waiting()'), true);
let due = await one('select jg_gifts_due()');
assert.equal(due.length, 1); assert.equal(due[0].to, B); assert.equal(due[0].n, 8); assert.ok(due[0].mins >= 25 && due[0].mins <= 31, `mins ${due[0].mins}`);
assert.deepEqual(await one('select jg_gifts_due()'), [], 'each gift once');
assert.equal(await one('select jg_push_extra_waiting()'), false, 'nothing left to send');

// ---- 🧩 the daily reminder
const localHour = async (tz) => Number(await one(`select extract(hour from now() at time zone $1)::int`, [tz]));
const tz = 'America/Chicago', h = await localHour(tz);
const dayNo = async (start) => Number(await one(`select ((now() at time zone $1)::date - $2::date) + 1`, [tz, start]));
await as(B); await one(`select jg_push_prefs_save('{"daily": true}', $1, $2)`, [h, tz]);
await as(C); await one(`select jg_push_prefs_save('{"daily": true}', $1, $2)`, [h, tz]);
await as(A); await one(`select jg_push_prefs_save('{"daily": true}', $1, $2)`, [(h + 3) % 24, tz]);   // Ann's hour isn't now
// Cal already did all three today; Ben did Daily Five only
await db.query(`insert into daily_fours_progress values ($1, jsonb_build_object($2::text, 0))`, [C, String(await dayNo('2026-12-27'))]);
await db.query(`insert into daily_five_progress values ($1, jsonb_build_object($2::text, 4)), ($3, jsonb_build_object($4::text, 3))`, [C, String(await dayNo('2026-12-28')), B, String(await dayNo('2026-12-28'))]);
await db.query('insert into dogdoku_daily values ($1, $2)', [C, await dayNo('2026-12-30')]);
assert.equal(await one('select jg_push_extra_waiting()'), true);
due = await one('select jg_daily_due()');
assert.equal(due.length, 1, 'Cal already played them all'); assert.equal(due[0].to, B); assert.deepEqual(due[0].left, ['fours', 'sudogku']);
assert.deepEqual(await one('select jg_daily_due()'), [], 'once a day');
assert.equal(await one('select jg_push_extra_waiting()'), false);
// nobody without a device on
await db.exec(`delete from jg_push_subs; update jg_push_prefs set daily_sent = null`);
assert.equal(await one('select jg_push_extra_waiting()'), false);
assert.deepEqual(await one('select jg_daily_due()'), []);

// ---- who may call what
const can = async (role, f) => one(`select has_function_privilege('${role}', 'public.${f}', 'execute')`);
for (const f of ['jg_push_who(uuid[], text)', 'jg_gifts_due()', 'jg_daily_due()', 'jg_push_extra_waiting()', 'jg_push_wants(uuid, text)'])
  for (const r of ['anon', 'authenticated']) assert.equal(await can(r, f), false, `${r} can't call ${f}`);
assert.equal(await can('authenticated', 'jg_push_prefs_save(jsonb, int, text)'), true);
assert.equal(await can('anon', 'jg_push_prefs_save(jsonb, int, text)'), false);
assert.equal(await can('service_role', 'jg_push_who(uuid[], text)'), true);

console.log('notify-prefs: all good');
