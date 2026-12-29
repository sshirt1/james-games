// Tests that the ⏰ timers (game_nights_cron.sql, brain_wager_cron.sql) call jg-push when something is due, and only then.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/timers.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite();
const job = (f, name) => { const s = fs.readFileSync(root + f, 'utf8'); return s.split(`cron.schedule('${name}'`)[1].split('$job$')[1]; };
await db.exec(`create schema net; create table net.sent (b jsonb);
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.sent values (body); select 1::bigint $$;
create table jg_game_nights (starts_at timestamptz, reminded_at timestamptz, cancelled boolean default false);
create table brain_wager_events (id int, deleted boolean default false, created_at timestamptz default now() - interval '3 days');
create table brain_wager_rounds (event_id int default 1, no int default 2, opens_at timestamptz, closes_at timestamptz, pushed_at timestamptz, reminded_at timestamptz);`);
const calls = async (sql) => { await db.exec('delete from net.sent'); await db.exec(sql); return (await db.query('select count(*)::int n from net.sent')).rows[0].n; };
const night = job('stats/supabase/game_nights_cron.sql', 'jg-night-reminders'), brain = job('brain-wager/supabase/brain_wager_cron.sql', 'brain-wager-push');
const n = async (at, more = 'null, false') => { await db.exec(`delete from jg_game_nights; insert into jg_game_nights values (now() + interval '${at}', ${more})`); return calls(night); };
assert.equal(await calls(night), 0);
assert.equal(await n('15 minutes'), 1); assert.equal(await n('1 minute'), 1); assert.equal(await n('-9 minutes'), 1);
assert.equal(await n('20 minutes'), 0); assert.equal(await n('-11 minutes'), 0); assert.equal(await n('10 minutes', 'now(), false'), 0); assert.equal(await n('10 minutes', 'null, true'), 0);
await db.exec(`insert into jg_game_nights select now() + interval '5 minutes' from generate_series(1, 5)`); assert.equal(await calls(night), 1);   // one call covers them all
const r = async (open, close, pushed = 'null', reminded = 'null', no = 2, ev = '1, false, now() - interval \'3 days\'') => {
  await db.exec(`delete from brain_wager_events; delete from brain_wager_rounds; insert into brain_wager_events values (${ev}); insert into brain_wager_rounds values (1, ${no}, now() + interval '${open}', now() + interval '${close}', ${pushed}, ${reminded})`); return calls(brain); };
assert.equal(await calls(brain), 0);
assert.equal(await r('-1 minute', '3 days'), 1); assert.equal(await r('-1 minute', '3 days', 'now()'), 0); assert.equal(await r('1 minute', '3 days'), 0);
assert.equal(await r('-2 days', '11 hours', 'now()'), 1); assert.equal(await r('-2 days', '11 hours', 'now()', 'now()'), 0); assert.equal(await r('-2 days', '13 hours', 'now()'), 0);
assert.equal(await r('-5 hours', '11 hours', 'now()'), 0); assert.equal(await r('-1 minute', '3 days', 'null', 'null', 2, '1, true, now()'), 0);
assert.equal(await r('-1 minute', '3 days', 'null', 'null', 1, '1, false, now()'), 0);   // round 1 that opened as it was made: nobody to tell
console.log('all good');
