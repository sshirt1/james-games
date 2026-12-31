// Tests stats/supabase/popular.sql (🔥 the home page's most-played order) in PGlite.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/popular.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname;
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema cron;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create table cron.jobs (name text primary key, s text, c text);
  create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.jobs values (a, b, c) on conflict (name) do update set s = b; select 1::bigint $$;
  create table pinochle_players (id uuid primary key, name text, created_at timestamptz default now());`);
await db.exec(fs.readFileSync(root + 'stats/supabase/usage.sql', 'utf8'));
const SQL = fs.readFileSync(root + 'stats/supabase/popular.sql', 'utf8');
await db.exec(SQL); await db.exec(SQL);   // safe to run again
const one = async (q) => Object.values((await db.query(q)).rows[0] || {})[0];
assert.deepEqual((await one('select jg_popular()')).order, []);
assert.equal(await one(`select count(*)::int from cron.jobs where name = 'jg-popular'`), 1);

const add = (dev, kind, game, daysAgo = 0) => db.query(`insert into jg_usage (at, device, kind, game) values (now() - $1 * interval '1 day', $2, $3, $4)`, [daysAgo, dev, kind, game]);
for (const d of ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']) await add(d, 'start', 'yaniv');          // 3 players
for (let i = 0; i < 9; i++) await add('dddddddd', 'start', 'pinball');                         // 1 player, many plays
await add('eeeeeeee', 'start', 'dogdoku'); await add('ffffffff', 'join', 'dogdoku-race');       // the race counts for Sudogku: 2
await add('gggggggg', 'start', 'mystery-colors'); await add('hhhhhhhh', 'start', 'color-corner'); // 2, and more plays than Sudogku
await add('gggggggg', 'start', 'color-corner');
await add('iiiiiiii', 'open', 'hearts');                                                        // only opened: not played
for (const d of ['j1j1j1j1', 'k1k1k1k1', 'l1l1l1l1', 'm1m1m1m1']) await add(d, 'start', 'spades', 8);   // last week's
assert.equal(await one('select jg_popular_refresh()'), 4);
const r = await one('select jg_popular()');
assert.deepEqual(r.order, ['yaniv', 'color-corner', 'dogdoku', 'pinball']);
assert.ok(r.at);

// nobody outside can read the counts, run the refresh or read the table
await db.exec('set role anon');
await assert.rejects(db.query('select * from jg_popular'), /permission/);
await assert.rejects(db.query('select jg_popular_refresh()'), /permission/);
assert.deepEqual((await one('select jg_popular()')).order.length, 4);
console.log('ok: popular.sql');
