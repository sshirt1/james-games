// Tests stats/supabase/spots.sql (holding live connections for the owner's games) in PGlite, with a pretend full site.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/spots.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const [J, B] = 'ab'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
await db.exec(`create role anon; create role authenticated; create schema auth; create schema net;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ select 1::bigint $$;
create table jg_owners (player_id uuid primary key); insert into jg_owners values ('${J}');
create table jg_feedback (id bigint generated always as identity, kind text, game text, message text, from_name text);
create table jg_game_nights (id uuid primary key default gen_random_uuid(), host uuid, label text, code text, room text, starts_at timestamptz, cancelled boolean default false);`);
for (const f of ['live', 'spots', 'live', 'spots']) await db.exec(sql(`stats/supabase/${f}.sql`));   // safe to run again

let no = 0; const page = () => `page${String(++no).padStart(8, '0')}`;
const ask = (code, p = page(), before = null) => one('select jg_spot($1,$2,$3)', [code, p, before]);
const fill = async (n) => { let ok = 0; for (let i = 0; i < n; i++) ok += await ask('PUBLC'); return ok; };
const empty = () => db.exec('delete from jg_live_now; delete from jg_spot_rooms; delete from jg_spot_holds');
const info = () => one('select jg_spots_info()');

// only the 5 are held: the public gets 195, then the owner and everyone with the owner's code still get in
await as(''); assert.equal(await fill(210), 195);
assert.equal(await ask('JAMES'), false);
await as(J); assert.equal(await ask('JAMES'), true);
await as(''); assert.equal(await ask('james'), true); assert.equal(await ask('OTHER'), false); assert.equal(await ask(''), false);
await as(B); assert.equal(await ask('JAMES'), true); assert.equal(await ask('OTHER'), false);

// a priority player uses a held spot, not a public one
await empty(); await as(J); for (let i = 0; i < 4; i++) await ask('JAMES');
await as(''); assert.equal(await fill(210), 195);

// a hold of 40, started while 180 are on: nobody goes, nobody new comes in, people already on can come back
await empty(); const kept = page(); await ask('PUBLC', kept); await fill(179);
await as(J); await one('select jg_spots_hold(40, null, now() + interval \'2 hours\')');
assert.equal((await info()).held, 40);
await as(''); assert.equal(await ask('PUBLC'), false);
assert.equal(await ask('PUBLC', kept), true);                       // the same page
const next = page(); assert.equal(await ask('NEWRM', next, kept), true);   // a reload, or the next page in the tab
assert.equal(await one('select count(*)::int from jg_live_now'), 180);      // ... which isn't counted twice
await as(J); assert.equal(await ask('JAMES'), true); await as('');
let vip = 0; for (let i = 0; i < 25; i++) vip += await ask('JAMES'); assert.equal(vip, 25);
// more spots while it's on, 100 at most, and 100 people in one of the owner's games all fit
await as(J); const h1 = (await info()).holds[0].id; await one('select jg_spots_add($1, 10)', [h1]); assert.equal((await info()).held, 50);
await one('select jg_spots_add($1, 90)', [h1]); assert.equal((await info()).held, 100);
await empty(); await one(`select jg_spots_hold(100, null, now() + interval '2 hours')`); await as(''); assert.equal(await fill(200), 100);
await as(J); await ask('EVENT'); await as(''); let many = 0; for (let i = 0; i < 99; i++) many += await ask('EVENT'); assert.equal(many, 99);
await as(J);
// ending it opens the site again
await as(J); await one('select jg_spots_change($1, true)', [(await info()).holds[0].id]); assert.equal((await info()).held, 5);
await empty(); await as(''); assert.equal(await fill(200), 195);

// more priority players than held spots: the public never goes past the total
await empty(); await as(J); for (let i = 0; i < 30; i++) await ask('JAMES');
await as(''); assert.equal(await fill(200), 170);

// a schedule: not before, yes during, not after; the biggest of two counts
await empty(); await as(J);
await one(`select jg_spots_hold(20, now() + interval '3 hours', now() + interval '5 hours')`); assert.equal((await info()).held, 5);
await db.exec(`update jg_spot_holds set starts_at = now() - interval '1 minute'`); assert.equal((await info()).held, 20);
await one(`select jg_spots_hold(10, null, now() + interval '1 hour')`); assert.equal((await info()).held, 20);
const id = (await info()).holds[0].id, was = await one('select ends_at from jg_spot_holds where id=$1', [id]);
await one('select jg_spots_change($1, false)', [id]); assert.equal((await one('select ends_at from jg_spot_holds where id=$1', [id])) - was, 3600000);
await db.exec(`update jg_spot_holds set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 second'`);
const after = await info(); assert.equal(after.held, 5); assert.equal(after.holds.length, 0);
await one('select jg_spots_always(0)'); assert.equal((await info()).held, 0);
await as(''); assert.equal(await fill(210), 200);
await as(J); assert.equal(await ask('JAMES'), true); await one('select jg_spots_always(5)');

// 📅 a game night: its code is a priority one even before the owner is there; the hold follows the game night
await empty(); const nid = await one(`insert into jg_game_nights (host, label, code, starts_at) values ('${J}', '🃏 Yaniv', 'PIZZA', now() + interval '30 minutes') returning id`);
await one('select jg_spots_night($1, 40)', [nid]); assert.equal((await info()).held, 40); assert.equal((await info()).holds[0].label, '🃏 Yaniv');
await as(''); assert.equal(await fill(200), 160); assert.equal(await ask('PIZZA'), true);
await as(J); await db.query(`update jg_game_nights set starts_at = now() + interval '3 days' where id = $1`, [nid]); assert.equal((await info()).held, 5); assert.equal((await info()).holds.length, 1);
await one('select jg_spots_night($1, 10)', [nid]); assert.equal((await info()).holds[0].n, 10);
await db.query('update jg_game_nights set cancelled = true where id = $1', [nid]); assert.equal((await info()).holds.length, 0);
// someone else's game night isn't a priority one
await db.exec(`insert into jg_game_nights (host, code, starts_at) values ('${B}', 'BENNY', now())`); await as(''); await fill(60); assert.equal(await ask('BENNY'), false);

// people who left don't count
await db.exec(`update jg_live_now set seen = now() - interval '3 minutes'`); assert.equal(await ask('PUBLC'), true);

// only owners, and only sensible numbers
for (const who of ['', B]) { await as(who); for (const q of ['jg_spots_info()', 'jg_spots_always(0)', `jg_spots_add('${J}', 5)`, `jg_spots_hold(5, null, now() + interval '1 hour')`, `jg_spots_change('${J}', true)`, `jg_spots_night('${J}', 5)`]) await assert.rejects(one(`select ${q}`), /not_owner/); }
await as(J);
for (const q of [`jg_spots_hold(0, null, now() + interval '1 hour')`, `jg_spots_hold(5, null, now() - interval '1 hour')`, `jg_spots_hold(5, null, now() + interval '13 hours')`, 'jg_spots_always(51)', `jg_spots_hold(101, null, now() + interval '1 hour')`]) await assert.rejects(one(`select ${q}`));
assert.equal(await one(`select has_function_privilege('anon', 'jg_spots_info()', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('anon', 'jg_spot(text,text,text)', 'execute')`), true);
console.log('all good');
