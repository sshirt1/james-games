// Tests supabase/bonus_round.sql, stats/supabase/path_place.sql and Bonus Round's medals in PGlite, with small stand-ins for the accounts.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/bonus-round/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const [A, B, C] = 'abc'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create function jg_can_see(p uuid) returns boolean language sql as $$ select p = auth.uid() $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$;
create table jg_async_games (id uuid primary key default gen_random_uuid(), game text, players uuid[], status text, state jsonb, winners uuid[]);
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cy');`);
for (const f of ['stats/supabase/medals.sql', 'stats/supabase/small_saves.sql', 'dogdoku/supabase/dogdoku.sql', 'treat-tray/supabase/treat_tray.sql', 'bonus-round/supabase/bonus_round.sql', 'bonus-round/supabase/bonus_round.sql', 'stats/supabase/path_place.sql', 'stats/supabase/path_place.sql', 'stats/supabase/medals.sql']) await db.exec(sql(f));
assert.equal(await one(`select count(*)::int from jg_medal_defs where game = 'bonusround' and fn = 'bonus_round_leaderboard'`), 12);
assert.equal(await one(`select count(*)::int from jg_medal_defs where game = 'bonusroundrace'`), 12);
const save = (g, d) => one('select jg_small_save($1, $2)', [g, JSON.stringify(d)]), row = async () => (await one('select bonus_round_leaderboard()'))[0];
const medals = async (p) => (await db.query('select medal from jg_medals where player_id = $1 order by 1', [p])).rows.map((x) => x.medal);
const place = (g, n = 0) => one('select jg_path_place($1, $2)', [g, n]), lv = (n, s = 3) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { s, t: 50, u: 1 }]));
// levels, stars and tries
await as(A); await save('bonus_round', { done: {}, tr: {} }); assert.equal(await row(), undefined); assert.deepEqual(await place('bonus_round'), { n: 0, place: null, players: 0, tied: 0, next: null, lead: null });
await save('bonus_round', { done: { 1: { s: 3 }, 2: { s: 1 }, 3: { s: 2 } }, tr: { 2: '300', 4: '210' } });
assert.deepEqual(await row(), { id: A, name: 'Ann', games: 4, wins: 1, level: 3, stars: 6, perfects: 1, duels: 0, duelWins: 0 }); assert.equal((await place('bonus_round')).n, 1);   // 3 levels solved, one of them on the first try, and level 4 tried
assert.deepEqual(await medals(A), ['bonusround.level.1']);
await save('bonus_round', { done: lv(12), tr: {} }); assert.deepEqual(await medals(A), ['bonusround.level.1', 'bonusround.level.10', 'bonusround.perfects.10']);
// strange saves break nothing
await as(C); await save('bonus_round', { done: { 1: 5, x: { s: 3 }, 2: { s: 'q' } }, tr: { 1: 7, 5: 'abc' } }); assert.equal((await row()).level, 2); await save('bonus_round', { done: [], tr: 4 }); assert.equal(await row(), undefined);
// a finished challenge; one that was given up doesn't count
const duel = async (state, w) => { const id = await one(`insert into jg_async_games (game, players, status, state) values ('bonus-round', $1, 'active', $2) returning id`, [[A, B], state]); await db.query(`update jg_async_games set status = 'done', winners = $2 where id = $1`, [id, w]); };
await duel({ r: [1, 2, 3] }, [B]); await duel({ r: [1], quit: A }, [B]); await duel({ r: [1, 2, 3] }, [A, B]);
await as(B); assert.deepEqual(await row(), { id: B, name: 'Ben', games: 2, wins: 1, level: 0, stars: 0, perfects: 0, duels: 2, duelWins: 1 }); assert.deepEqual(await medals(B), ['bonusround.duelWins.1']);
// places: only people with a solved level count, ties share a place, and the device's own count is believed until the save arrives
assert.deepEqual(await place('bonus_round'), { n: 0, place: null, players: 1, tied: 0, next: 12, lead: null });
assert.deepEqual(await place('bonus_round', 5), { n: 5, place: 2, players: 2, tied: 0, next: 7, lead: null }); assert.deepEqual(await place('bonus_round', 12), { n: 12, place: 1, players: 2, tied: 1, next: null, lead: null });
await save('bonus_round', { done: lv(20, 1) }); assert.equal((await place('bonus_round')).n, 0); await save('bonus_round', { done: { ...lv(20), 21: { s: 2 } } }); assert.deepEqual(await place('bonus_round', 3), { n: 20, place: 1, players: 2, tied: 0, next: null, lead: 8 });
await as(A); assert.deepEqual(await place('bonus_round'), { n: 12, place: 2, players: 2, tied: 0, next: 8, lead: null });
await save('comet_keys', { lv: { 0: { s: 3 }, 1: { s: 2 } } }); assert.equal((await place('comet_keys')).n, 2); await save('cryptograms', { done: lv(4) }); assert.equal((await place('cryptograms')).n, 4); await save('calc_quest', { done: lv(6) }); assert.equal((await place('calc_quest')).n, 6);
await one('select treat_tray_save($1, null)', [JSON.stringify({ 0: 2, 1: 1 })]); assert.equal((await place('treat_tray')).n, 2);
await one('select dogdoku_report($1)', [JSON.stringify({ id: 'abcdefgh1', level: 1, won: true, livesLost: 0 })]); assert.deepEqual(await place('dogdoku'), { n: 1, place: 1, players: 1, tied: 0, next: null, lead: null });
assert.equal((await place('jam_room')).n, 0); await as(''); await assert.rejects(place('dogdoku'));
// the live game
await as(A); const g = { id: 'race-00001', rounds: 3, diff: 'mix', clock: 20, startedAt: 1798000000000, players: [{ userId: A, name: 'Ann', place: 1, stars: 9, firsts: 3, solved: 3, bestMs: 4200 }, { userId: B, name: 'Ben', place: 2, stars: 99, firsts: 0, solved: 2, bestMs: null }, { name: 'Guest', place: 3, stars: 0 }] };
const report = (x) => one('select bonus_round_race_report_game($1)', [JSON.stringify(x)]);
assert.deepEqual(await report(g), { ok: true }); assert.equal((await report(g)).duplicate, true); await as(C); await assert.rejects(report({ ...g, id: 'race-00002' }));
await as(A); const r = (await one('select bonus_round_race_leaderboard()'))[0]; assert.deepEqual([r.games, r.wins, r.firsts, r.solved, r.stars], [1, 1, 3, 3, 9]); assert.ok((await medals(A)).includes('bonusroundrace.wins.1'));
assert.equal(await one(`select stars from bonus_round_race_game_players where seat = 1`), 9);   // never more than 3 a round
for (const f of ['bonus_round_leaderboard_all()', 'bonus_round_race_leaderboard_all()', 'jg_path_levels(text)']) assert.equal(await one(`select has_function_privilege('authenticated', '${f}', 'execute')`), false, f);
assert.equal(await one(`select has_function_privilege('anon', 'jg_path_place(text,int)', 'execute')`), false);
assert.ok((await one('select jg_trophies()')).bonus_round_leaderboard.perfects.best === 20);
console.log('ok: database');
