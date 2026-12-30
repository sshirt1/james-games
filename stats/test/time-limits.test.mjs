// Tests ⏰ time limits (stats/supabase/time_limits.sql) and 🔗 challenge links with 👤 guests (stats/supabase/guests.sql),
// on top of stats/supabase/async_games.sql, in PGlite:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/time-limits.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const id = (c) => `00000000-0000-0000-0000-0000000000${c}`;
const [A, B, C, G] = ['0a', '0b', '0c', '99'].map(id);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const as = (u, anon = false) => db.exec(`set test.uid = '${u}'; set test.anon = '${anon}'`);
const fails = async (q, p, re) => { await assert.rejects(db.query(q, p), re); };
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('is_anonymous', coalesce(nullif(current_setting('test.anon', true), ''), 'false')::boolean) $$;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz, raw_user_meta_data jsonb default '{}');
create table auth.identities (user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);
create table pinochle_players (id uuid primary key references auth.users (id) on delete cascade, name text not null, avatar jsonb, hidden boolean not null default false, created_at timestamptz default now());
create unique index on pinochle_players (lower(name));
create table jg_player_days (player_id uuid, day date, game text, n int);`);
for (const [u, n] of [[A, 'Ann'], [B, 'Ben'], [C, 'Cal']]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [u, `${n.toLowerCase()}@players.clabyosh-pinochle.app`]);
  await db.query('insert into pinochle_players (id, name) values ($1, $2)', [u, n]);
}
await db.exec(sql('stats/supabase/change_name.sql').replace(/[\s\S]*?(create or replace function public\.jg_name_email)/, '$1'));
await db.exec(sql('stats/supabase/async_games.sql'));
for (let i = 0; i < 2; i++) { await db.exec(sql('stats/supabase/time_limits.sql')); await db.exec(sql('stats/supabase/guests.sql')); }   // safe to run again

const make = async (game, players, state, limit = 72, turn = players[0]) => (await one('select jg_async_create($1, $2, $3, $4, $5, null, $6)', [game, game, players, turn, state, limit])).id;
const row = (g) => db.query('select status, winners, turn, state, summary, limit_hours, deadline, moved from jg_async_games where id = $1', [g]).then((r) => r.rows[0]);
const late = (g, hours = 1) => db.query(`update jg_async_games set deadline = now() - make_interval(hours => $2) where id = $1`, [g, hours]);
const move = (g, state, turn, done = false) => one('select jg_async_move($1, (select version from jg_async_games where id = $1), $2, $3, null, $4, null, false)', [g, state, turn, done]);

// ---- the clock
await as(A);
const g1 = await make('bonus-round', [A, B], { v: 1, r: [] }, 24);
let r = await row(g1);
assert.equal(r.limit_hours, 24); assert.deepEqual(r.moved, [A]);
assert.ok(Math.abs(Date.parse(r.deadline) - Date.now() - 24 * 3600e3) < 60e3, 'a day to move');
assert.equal((await one('select jg_async_get($1)', [g1])).accepted, false);
const g9 = await make('bonus-round', [A, B], { v: 1, r: [] }, 999);
assert.equal((await row(g9)).limit_hours, 72, 'odd limits are 3 days');
await late(g1, 5); await move(g1, { v: 1, r: [1] }, B);       // Ann moves: the clock starts again
r = await row(g1); assert.ok(Date.parse(r.deadline) > Date.now() + 23 * 3600e3);

// ---- never accepted: gone, counts for nobody
await late(g1);
assert.equal(await one('select jg_async_expire()'), 1);
assert.equal(await row(g1), undefined);

// ---- a turn game where Ben stopped: Ann wins by time-out
const g2 = await make('cryptograms', [A, B], { v: 1, r: [] });
await move(g2, { v: 1, r: [1] }, B); await as(B); await move(g2, { v: 1, r: [2] }, A); await as(A); await move(g2, { v: 1, r: [3] }, B);
assert.deepEqual((await row(g2)).moved.sort(), [A, B].sort());
await late(g2); await one('select jg_async_expire()');
r = await row(g2);
assert.equal(r.status, 'done'); assert.deepEqual(r.winners, [A]); assert.equal(r.state.quit, 1); assert.equal(r.state.late, true); assert.equal(r.deadline, null);
assert.equal(r.summary, '⏰ Ben ran out of time.');

// ---- Daily Five: both play at once, whoever finished fewer words loses; even is a tie
const g3 = await make('daily-five', [A, B], { v: 1, c: [0, 0] }, 72, B);
await as(B); await move(g3, { v: 1, c: [0, 3] }, B);
await late(g3); await one('select jg_async_expire()');
r = await row(g3); assert.deepEqual(r.winners, [B]); assert.equal(r.state.quit, 0);
await as(A);
const g4 = await make('word-shake', [A, B], { v: 1, c: [0, 0], grids: [[]] }, 72, A);
await move(g4, { v: 1, c: [1, 0], grids: [[]] }, B); await as(B); await move(g4, { v: 1, c: [1, 1], grids: [[]] }, B);
await late(g4); await one('select jg_async_expire()');
r = await row(g4); assert.deepEqual(r.winners.sort(), [A, B].sort()); assert.equal(r.summary, '⏰ Time ran out. It’s a tie!');

// ---- Word Garden: with 3 players the late one is out and the game goes on; with 2 left, it ends
await as(A);
const wg = { players: [{ name: 'Ann' }, { name: 'Ben' }, { name: 'Cal' }], out: [false, false, false], turn: 1, scores: [10, 5, 7],
  moves: [{ p: 0, kind: 'play', words: ['CAT', 'AT'], pts: 10 }, { p: 2, kind: 'play', words: ['DOG'], pts: 7, bingo: true }] };
const g5 = await make('word-garden', [A, B, C], wg, 72, A);
await move(g5, { ...wg, turn: 1 }, B); await as(B); await move(g5, { ...wg, turn: 2 }, C); await as(C); await move(g5, { ...wg, turn: 1 }, B);
await late(g5); await one('select jg_async_expire()');
r = await row(g5);
assert.equal(r.status, 'active'); assert.equal(r.turn, C); assert.equal(r.state.turn, 2); assert.deepEqual(r.state.out, [false, true, false]);
assert.equal(r.state.moves.at(-1).late, true);
await late(g5); await one('select jg_async_expire()');
r = await row(g5);
assert.equal(r.status, 'done'); assert.deepEqual(r.winners, [A]); assert.deepEqual(r.state.over.winners, [0]); assert.equal(r.state.over.reason, 'time');
assert.deepEqual(r.state.stats[0], { plays: 1, words: 2, bingos: 0, best: { w: 'CAT', pts: 10 } });
assert.equal(r.state.stats[2].bingos, 1);

// ---- reminders and time-out notices, each once
await as(A);
const g6 = await make('calc-quest', [A, B], { v: 1, r: [] }, 72, B);
await as(B); await move(g6, { v: 1, r: [1] }, A);
await db.query(`update jg_async_games set deadline = now() + interval '20 hours' where id = $1`, [g6]);
let due = await one('select jg_async_due()');
assert.deepEqual(due.filter((d) => d.kind === 'soon').map((d) => [d.id, d.to]), [[g6, [A]]]);
assert.deepEqual(due.filter((d) => d.kind === 'late').map((d) => d.id).sort(), [g2, g3, g4, g5].sort());
assert.deepEqual(await one('select jg_async_due()'), [], 'each only once');
assert.equal(await one(`select has_function_privilege('authenticated', 'jg_async_due()', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('authenticated', 'jg_async_expire()', 'execute')`), false);
console.log('ok: time limits');

// ---- 🔗 a link challenge, taken by a guest
await as(A);
const tok = await one(`select jg_async_offer('bonus-round', '🎁 Bonus Round', '{"v":1,"r":[],"sn":["","x"]}', 'Ann challenged you', 168)`);
assert.match(tok, /^[0-9a-f]{16}$/);
assert.equal((await one('select jg_async_offers_mine($1)', ['bonus-round'])).length, 1);
await fails('select jg_async_offer_take($1)', [tok], /your own/);
await as('');
let peek = await one('select jg_async_offer_peek($1)', [tok]);
assert.equal(peek.from, 'Ann'); assert.equal(peek.open, true); assert.equal(peek.limitHours, 168);
assert.equal(await one(`select has_function_privilege('anon', 'jg_async_offer_peek(text)', 'execute')`), true);
assert.equal(await one(`select has_function_privilege('anon', 'jg_async_offer_take(text)', 'execute')`), false);
// the guest: an anonymous sign-in picks a name
await db.query('insert into auth.users (id, is_anonymous) values ($1, true)', [G]);
await as(G, false); await fails('select jg_guest_start($1)', ['Gus'], /Not a guest/);
await as(G, true); await fails('select jg_guest_start($1)', ['ann'], /taken/);
assert.equal((await one('select jg_guest_start($1)', ['Gus'])).guest, true);
assert.equal(await one('select hidden from pinochle_players where id = $1', [G]), true);
const took = await one('select jg_async_offer_take($1)', [tok]);
assert.equal((await one('select jg_async_offer_take($1)', [tok])).id, took.id, 'taking it again opens the same game');
r = await row(took.id);
assert.equal(r.turn, G); assert.equal(r.limit_hours, 168); assert.deepEqual(r.moved, [A], 'not accepted until the guest moves');
assert.deepEqual(await one('select players from jg_async_games where id = $1', [took.id]), [G, A]);
await as(C); await fails('select jg_async_offer_take($1)', [tok], /already took/);
assert.equal((await one('select jg_async_offer_peek($1)', [tok])).open, false);
await as(A); assert.equal((await one('select jg_async_offers_mine(null)')).length, 0);
// the guest makes an account: the device links the pretend email and PIN, then jg_guest_keep, with a new name
await as(G, true); assert.equal(await one('select jg_guest_check($1)', ['Gus G']), true); await fails('select jg_guest_check($1)', ['Ben'], /taken/);
await fails('select jg_guest_keep($1)', ['Gus G'], /Make the account first/);
await db.query(`update auth.users set email = 'gus-g@players.clabyosh-pinochle.app', is_anonymous = false where id = $1`, [G]);
await as(G, false);
const kept = await one('select jg_guest_keep($1)', ['Gus G']);
assert.equal(kept.name, 'Gus G'); assert.equal(kept.guest, false); assert.equal(await one('select hidden from pinochle_players where id = $1', [G]), false);
assert.equal((await one('select jg_async_get($1)', [took.id])).players[0].name, 'Gus G', 'the games are still theirs');
// tidying: an untaken link that ran out goes, and a guest who never played goes after 7 days
await as(A);
const tok2 = await one(`select jg_async_offer('daily-five', '🖐️ Daily Five', '{"v":1}', null, 24)`);
await db.query(`update jg_async_offers set expires_at = now() - interval '1 minute' where token = $1`, [tok2]);
const H = id('98'); await db.query(`insert into auth.users (id, is_anonymous, created_at) values ($1, true, now() - interval '8 days')`, [H]);
const P = id('97'); await db.query(`insert into auth.users (id, is_anonymous, created_at) values ($1, true, now() - interval '8 days'); `, [P]);
await db.query(`insert into jg_player_days values ($1, current_date, 'yaniv', 1)`, [P]);
assert.equal(await one('select jg_guest_tidy()'), 1);
assert.equal(await one('select count(*)::int from auth.users where id = $1', [H]), 0);
assert.equal(await one('select count(*)::int from auth.users where id = $1', [P]), 1, 'a guest who played a live game stays');
assert.equal(await one('select count(*)::int from jg_async_offers where token = $1', [tok2]), 0);
await fails(`select jg_async_offer('word-garden', 'x', '{}')`, [], /can’t be sent/);
console.log('ok: links and guests');
