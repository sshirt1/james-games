// Tests stats/supabase/level_games.sql (Cryptograms and Calc Quest: Leaderboard, medals, live races) in PGlite, with small stand-ins for the accounts.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/level-games.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), sql = (f) => fs.readFileSync(root + f, 'utf8');
const [A, B] = 'ab'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create function jg_can_see(p uuid) returns boolean language sql as $$ select p = auth.uid() $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$;
create table jg_async_games (id uuid primary key default gen_random_uuid(), game text, players uuid[], status text, state jsonb, winners uuid[]);
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');`);
for (const f of ['stats/supabase/medals.sql', 'stats/supabase/small_saves.sql', 'stats/supabase/level_games.sql', 'stats/supabase/level_games.sql', 'stats/supabase/medals.sql']) await db.exec(sql(f));
const medals = async (p, g) => (await db.query('select medal from jg_medals where player_id = $1 and medal like $2 order by 1', [p, g + '.%'])).rows.map((x) => x.medal.slice(g.length + 1));
const lv = (n, s = 3) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { s, t: 50, u: 1 }]));
for (const [save, duel, key, fn, last] of [['cryptograms', 'cryptograms', 'cryptograms', 'cryptograms', 500], ['calc_quest', 'calc-quest', 'calcquest', 'calc_quest', 360]]) {
  assert.equal(await one('select count(*)::int from jg_medal_defs where game = $1 and fn = $2', [key, fn + '_leaderboard']), 12);
  assert.equal(await one('select count(*)::int from jg_medal_defs where game = $1 and fn = $2', [key + 'race', fn + '_race_leaderboard']), 12);
  assert.equal(await one(`select max(min)::int from jg_medal_defs where game = $1 and field = 'level'`, [key]), last);
  assert.equal(Object.keys((await import(`${root}${duel}/engine.js`))).includes('COUNT') && (await import(`${root}${duel}/engine.js`)).COUNT, last);   // more levels? Then the last medal needs more too
  const put = (d) => one('select jg_small_save($1, $2)', [save, JSON.stringify(d)]), row = async () => (await one(`select ${fn}_leaderboard()`))[0];
  await as(A); await put({ done: {} }); assert.equal(await row(), undefined);
  await put({ done: { ...lv(9), 10: { s: 1 } }, part: { 11: { g: {} } } });
  assert.deepEqual(await row(), { id: A, name: 'Ann', games: 10, wins: 10, sure: 10, level: 10, stars: 28, perfects: 9, duels: 0, duelWins: 0 }); assert.deepEqual(await medals(A, key), ['level.1', 'level.10']);
  const end = async (state, w) => { const id = await one(`insert into jg_async_games (game, players, status, state) values ($1, $2, 'active', $3) returning id`, [duel, [A, B], state]); await db.query(`update jg_async_games set status = 'done', winners = $2 where id = $1`, [id, w]); };
  await end({ r: [1, 2] }, [B]); await end({ r: [1], quit: A }, [B]); await end({ r: [1, 2] }, [A, B]);
  await as(B); assert.deepEqual(await row(), { id: B, name: 'Ben', games: 2, wins: 1, sure: 0, level: 0, stars: 0, perfects: 0, duels: 2, duelWins: 1 }); assert.deepEqual(await medals(B, key), ['duelWins.1']);
  await put({ done: { 1: 5, x: { s: 3 }, 2: { s: 'q' } } }); assert.equal((await row()).level, 2); await put({ done: [] }); assert.equal((await row()).level, 0);
  // the live race
  const g = { id: `race-${key}`, rounds: 1, diff: 'mix', time: 0, startedAt: 1798000000000, players: [{ userId: A, name: 'Ann', place: 1, stars: 3, firsts: 1, solved: 1, bestMs: 42000 }, { userId: B, name: 'Ben', place: 2, stars: 99 }] }, rep = (x) => one(`select ${fn}_race_report_game($1)`, [JSON.stringify(x)]);
  assert.deepEqual(await rep(g), { ok: true }); assert.equal((await rep(g)).duplicate, true); await as(''); await assert.rejects(rep({ ...g, id: 'race-00002' })); await as(A);
  const r = (await one(`select ${fn}_race_leaderboard()`))[0]; assert.deepEqual([r.games, r.wins, r.firsts, r.solved, r.stars], [1, 1, 1, 1, 3]); assert.deepEqual(await medals(A, key + 'race'), ['wins.1']);
  assert.equal(await one(`select seconds from ${fn}_race_games`), 0);
  for (const f of [`${fn}_leaderboard_all()`, `${fn}_race_leaderboard_all()`, 'jg_level_board(text,text)']) assert.equal(await one(`select has_function_privilege('authenticated', '${f}', 'execute')`), false, f);
}
// win rates leave out levels, which can't be lost: Ann has 4 challenges and 2 races (2 of 6 won), Ben the same 6 (2 won)
const t = (await one('select jg_trophies()')).all; assert.equal(t.wins.best, 22); assert.equal(t.pct.best, 33);
console.log('ok: database');
