// Tests plate-spotter/supabase/plate_trips.sql in PGlite, with small stand-ins for the accounts and friends.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/plate-spotter/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const sql = fs.readFileSync(new URL('../supabase/plate_trips.sql', import.meta.url), 'utf8'), db = new PGlite(), [A, B, C, D] = 'abcd'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const SETUP = `create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create table pals (a uuid, b uuid);
create function jg_is_friend(x uuid, y uuid) returns boolean language sql stable as $$ select exists (select 1 from public.pals where (a = x and b = y) or (a = y and b = x)) $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql stable as $$ select coalesce((select hidden from public.pinochle_players where id = p), false) $$;
insert into pinochle_players values ('${A}', 'Ann', false), ('${B}', 'Ben', false), ('${C}', 'Cy', true), ('${D}', 'Dee', false); insert into pals values ('${A}', '${B}'), ('${C}', '${A}'), ('${B}', '${D}');`;
await db.exec(SETUP); await db.exec(sql); await db.exec(sql);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
const T = (o) => JSON.stringify({ n: 'Trip', h: 'IL', p: ['Ann'], f: {}, t: 1, u: 1, ...o }), share = (id, to, t = T()) => one('select plate_trip_share($1, $2, $3)', [id, t, to]), list = (k = {}) => one('select plate_trip_list($1)', [JSON.stringify(k)]), save = (id, v, t) => one('select plate_trip_save($1, $2, $3)', [id, v, t]), leave = (id, who = null) => one('select plate_trip_leave($1, $2)', [id, who]);
await as(''); await assert.rejects(share('trip1', [B])); assert.deepEqual(await list(), []);
await as(A); await assert.rejects(share('trip1', [])); await assert.rejects(share('trip1', [B], '{"f": 1}')); await assert.rejects(share('BAD', [B])); assert.deepEqual(await share('trip1', [B, D, A, B]), [B], 'only friends, once each');
let [t] = await list(); assert.equal(t.keep, true); assert.deepEqual(t.who, [{ id: B, name: 'Ben' }]); assert.equal(t.v, 1); assert.equal((await list({ trip1: 1 }))[0].trip, null);
await as(B); [t] = await list(); assert.equal(t.keep, false); assert.equal(t.trip.n, 'Trip'); assert(t.at > 1.7e9); await assert.rejects(share('trip1', [D]), /Only the person/); await assert.rejects(leave('trip1', A), /Only the person/);
assert.deepEqual(await save('trip1', 1, T({ n: 'Two' })), { v: 2 }); await as(A); const r = await save('trip1', 1, T({ n: 'Old' })); assert.equal(r.v, 2); assert.equal(r.trip.n, 'Two', 'someone else saved first'); assert.equal((await list())[0].trip.n, 'Two');
await as(D); await assert.rejects(save('trip1', 2, T()), /not in this trip/); assert.deepEqual(await list(), []); await assert.rejects(share('trip1', [B]), /Only the person/, 'someone else’s id'); await leave('trip1'); await as(A); await assert.rejects(save('trip1', 2, T({ n: 'x'.repeat(9000) })));
assert.deepEqual(await share('trip1', [C]), [C]); await as(B); assert.deepEqual((await list())[0].who.map((p) => p.name), ['Ann', '🙈 Hidden']); await as(A); assert.deepEqual((await list())[0].who.map((p) => p.name), ['Ben', 'Cy']);
await leave('trip1', C); await leave('trip1'); assert.deepEqual(await list(), []); await as(B); [t] = await list(); assert.equal(t.keep, true, 'the next one keeps it'); assert.deepEqual(t.who, []); await leave('trip1'); assert.equal(await one('select count(*)::int from plate_spotter_trips'), 0);
for (const f of ['plate_trip_keeper(text)', 'plate_trip_ok(jsonb)']) assert.equal(await one(`select has_function_privilege('authenticated', '${f}', 'execute')`), false); for (const f of ['plate_trip_list(jsonb)', 'plate_trip_save(text,int,jsonb)']) assert.equal(await one(`select has_function_privilege('anon', '${f}', 'execute')`), false); assert.equal(await one(`select has_table_privilege('authenticated', 'plate_spotter_trips', 'select')`), false);
console.log('ok: database');
