// Tests stats/supabase/level_times.sql and treat_tray.sql in PGlite, and that the page (pinochle/js/leveltimes.js) agrees with the database.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/level-times.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const T = await import(`${root}pinochle/js/leveltimes.js`), CQ = await import(`${root}calc-quest/engine.js`), CR = await import(`${root}cryptograms/engine.js`), BR = await import(`${root}bonus-round/engine.js`);
const [A, B, C] = 'abc'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`), times = (g) => one('select jg_level_times($1)', [g]);
// the page's rules
assert.equal(T.median([10, 20, 9000]), 20); assert.equal(T.median([10, 20, 30, 9000]), 25); assert.equal(T.median([10, 20, T.MISS]), 20); assert.equal(T.median([10, T.MISS]), T.MISS); assert.equal(T.median([null, 7]), 7); assert.equal(T.median([]), null); assert.equal(T.median([T.MISS, T.MISS, 5]), T.MISS);
assert.equal(T.short('cryptograms', 3661), '1:01:01'); assert.equal(T.short('cryptograms', 59.6), '1:00'); assert.equal(T.short('bonus_round', 124), '12.4s');
// merging two devices: a replay never changes the first time, either way round
for (const E of [CQ, CR, BR]) { const a = { done: { 1: { s: 3, t: 40, f: 90, u: 5 } } }, b = { done: { 1: { s: 3, t: 20, u: 9 } } }; assert.deepEqual(E.merge(a, b), E.merge(b, a)); assert.equal(E.merge(a, b).done[1].f, 90); assert.equal(E.merge(b, b).done[1].f, undefined); }
assert.deepEqual(CQ.merge({ sp: [3, 50, 1] }, { sp: [3, 70, 0] }).sp, [3, 70, 0]); assert.equal(CQ.merge({ sp: [3, 50, 1] }, { done: { 3: { s: 3, t: 9 } } }).sp, undefined);

await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create table jg_friends (a uuid, b uuid, status text);
create table dogdoku_progress (player_id uuid primary key, level int);
create table dogdoku_results (id text primary key, player_id uuid, level int, won boolean, lives_lost int, hints int, seconds int, counted boolean, played_at timestamptz default clock_timestamp());
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cat'); insert into jg_friends values ('${B}', '${A}', 'friends'), ('${A}', '${C}', 'asked');`);
for (const f of ['stats/supabase/small_saves.sql', 'treat-tray/supabase/treat_tray.sql', 'treat-tray/supabase/treat_tray.sql', 'stats/supabase/level_times.sql', 'stats/supabase/level_times.sql']) await db.exec(sql(f));
const agree = (r, mine, theirs, n) => { const nul = (x) => (x === T.MISS ? null : x); assert.deepEqual([r.friends[0].name, r.friends[0].n, r.friends[0].me, r.friends[0].them], ['Ben', n, nul(T.median(mine)), nul(T.median(theirs))]); };
for (const g of ['cryptograms', 'calc_quest', 'bonus_round']) {
  const a = { 1: { s: 3, t: 50 }, 2: { s: 3, t: 20, f: 300 }, 3: { s: 2, t: 80 }, 4: { s: 3, t: 60 }, 5: { s: 3, t: 1 } }, b = { 1: { s: 3, t: 70 }, 2: { s: 1, t: 90 }, 3: { s: 1, t: 100 }, 4: { s: 3, t: 10 } };
  await as(C); await one('select jg_small_save($1,$2)', [g, JSON.stringify({ done: a })]); await as(B); await one('select jg_small_save($1,$2)', [g, JSON.stringify({ done: b })]); await as(A); assert.deepEqual((await times(g)).friends, []); await one('select jg_small_save($1,$2)', [g, JSON.stringify({ done: a })]);
  const l = (d) => [1, 2, 3, 4].map((n) => T.firstTime(g, d[n])), r = await times(g); assert.equal(r.friends.length, 1); agree(r, l(a), l(b), 4); assert.equal(r.mine, null);   // Cat hasn't said yes, so she isn't there
}
// Treat Tray: the first time stays, a page with no clock still saves, and time spent is kept until the puzzle is solved
const put = (d, t) => (t === undefined ? one('select treat_tray_save($1,$2)', [d, null]) : one('select treat_tray_save($1,$2,$3)', [d, null, t])), got = async () => (await one('select treat_tray_load()')).times;
await as(A); await put({ 0: 2 }); await put({ 0: 2, 1: 2 }, { f: { 1: 60, 7: 5, x: 1 }, sp: [2, 30, 1] }); assert.deepEqual(await got(), { f: { 1: 60 }, sp: [2, 30, 1] });
await put({ 1: 2 }, { f: { 1: 10 }, sp: [2, 9, 0] }); assert.deepEqual(await got(), { f: { 1: 60 }, sp: [2, 30, 1] }); await put({ 1: 2, 2: 1, 3: 2 }, { f: { 2: 130, 3: 44 } }); assert.deepEqual(await got(), { f: { 1: 60, 2: 130, 3: 44 } }); await put({ 1: 2 }); assert.equal((await got()).f[1], 60);
await as(B); await put({ 1: 2, 2: 2, 3: 2 }, { f: { 1: 50, 2: 51, 3: 52 } }); await as(A); agree(await times('treat_tray'), [60, 130, 44], [50, 51, 52], 3);
// Sudogku: the first counted try at each beaten level, with 30 seconds for each heart or sniff
let k = 0; const res = (p, level, won, lost, hints, seconds, counted = true) => db.query('insert into dogdoku_results values ($1,$2,$3,$4,$5,$6,$7,$8)', [`r${k++}`, p, level, won, lost, hints, seconds, counted]);
await db.exec(`insert into dogdoku_progress values ('${A}', 5), ('${B}', 4)`);
await res(A, 1, true, 1, 1, 40); await res(A, 1, true, 0, 0, 5, false); await res(A, 2, false, 3, 0, 9); await res(A, 2, true, 0, 0, 20); await res(A, 3, true, 0, 0, 33); await res(A, 4, true, 0, 0, null); await res(A, 5, false, 3, 0, 8);
for (const l of [1, 2, 3]) await res(B, l, true, 0, 0, 10 * l);
const d = await times('dogdoku'); assert.deepEqual(d.mine, { 1: 100, 2: null, 3: 33 }); agree(d, [100, T.MISS, 33], [10, 20, 30], 3);
await as(''); await assert.rejects(times('dogdoku')); assert.equal(await one(`select has_function_privilege('authenticated', 'jg_first_times(text,uuid[])', 'execute')`), false); assert.equal(await one(`select has_function_privilege('anon', 'jg_level_times(text)', 'execute')`), false);
console.log('ok: first-try times');
