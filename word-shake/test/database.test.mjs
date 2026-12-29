// Tests supabase/word_shake_duel.sql with the real word_shake.sql, async_games.sql, medals.sql and bricks.sql in PGlite, with small stand-ins for the accounts.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/word-shake/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname, E = createRequire(import.meta.url)('../engine.js'), db = new PGlite();
const id = (c) => `00000000-0000-0000-0000-00000000000${c}`, A = id('a'), B = id('b'), C = id('c'), json = JSON.stringify;
const one = async (sql, p) => Object.values((await db.query(sql, p)).rows[0] || {})[0], as = (u) => db.exec(`set test.uid = '${u}'`), file = (f) => fs.readFileSync(root + f, 'utf8');
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
create function jg_is_friend(p uuid, q uuid) returns boolean language sql as $$ select true $$; create function jg_can_see(p uuid) returns boolean language sql as $$ select true $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$; create function jg_am_owner() returns boolean language sql as $$ select false $$;
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cat');`);
for (const f of ['../stats/supabase/async_games.sql', 'supabase/word_shake.sql', 'supabase/word_shake_duel.sql', 'supabase/word_shake_duel.sql', '../stats/supabase/medals.sql', '../stats/supabase/bricks.sql']) await db.exec(file(f));

const G1 = [...'catsodogrunsteel'], G2 = [...'planetsiorecamed'];
const make = (cfg = {}, grids = [G1, G2]) => one('select jg_async_create($1, $2, $3, $4, $5)', ['word-shake', '🔠 Word Shake', [A, B], B, json({ v: 1, cfg: { size: 4, time: 60, rounds: grids.length, minLen: 3, words: 'everyday', same: 'cross', ...cfg }, grids, c: [0, 0] })]);
const duel = (g, n = null, w = null, done = false) => one('select word_shake_duel($1, $2, $3, $4)', [g, n, w && json(w), done]);
await as(A); let g = (await make()).id, d;
await as(C); await assert.rejects(duel(g)); await as(''); await assert.rejects(duel(g));
// words only add up, a round starts once, and the next one waits for it
await as(A); d = await duel(g); assert.deepEqual(d.mine, []); d = await duel(g, 1); assert.deepEqual(d.mine, []);
d = await duel(g, 0); const s = d.mine[0].s; assert.ok(Math.abs(d.now - s) < 1000); d = await duel(g, 0); assert.equal(d.mine[0].s, s);
d = await duel(g, 0, ['cat', 'dog', 'cat', 'at', 'X!']); assert.deepEqual(d.mine[0].w, ['cat', 'dog']); d = await duel(g, 0, ['cats']); assert.deepEqual(d.mine[0].w, ['cat', 'dog', 'cats']);
d = await duel(g, 1); assert.equal(d.mine.length, 1); await assert.rejects(duel(g, 2)); await assert.rejects(duel(g, 0, 'cat'));
d = await duel(g, 0, ['dog', 'steel'], true); assert.deepEqual(d.game.state.c, [1, 0]); assert.equal(d.game.turn, B); d = await duel(g, 0, ['runs'], true); assert.equal(d.mine[0].w.length, 4);
// Ben sees that a round is done, but none of the words
await as(B); d = await duel(g); assert.ok(!json(d).includes('steel')); assert.ok(!json(await one('select jg_async_list($1)', ['word-shake'])).includes('steel'));
assert.equal(await one(`select has_table_privilege('authenticated', 'word_shake_duels', 'select')`), false);
await as(A); await duel(g, 1); d = await duel(g, 1, ['plane', 'planet'], true); assert.equal(d.game.status, 'active'); assert.equal(d.game.turn, B); assert.equal(d.game.state.r, undefined);
await db.query(`update jg_async_games set created_at = now() - interval '1 hour' where id = $1`, [g]);   // (a game over in seconds pays no Bricks)
await as(B); await duel(g, 0); await duel(g, 0, ['cat', 'dogs', 'run'], true); await duel(g, 1); d = await duel(g, 1, [], true);
assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.state.r, [[['cat', 'dog', 'cats', 'steel'], ['cat', 'dogs', 'run']], [['plane', 'planet'], []]]);
assert.deepEqual(d.game.state.pts, [1 + 2 + 3 + 3 + 4, 2 + 1]); assert.deepEqual(d.game.winners, [A]);
// stats, medals and Bricks
assert.deepEqual((await db.query('select seat, score, place, words, unique_words, longest, best_round from word_shake_game_players where game_id = $1 order by seat', [`duel-${g}`])).rows,
  [{ seat: 0, score: 13, place: 1, words: 6, unique_words: 5, longest: 'planet', best_round: 7 }, { seat: 1, score: 3, place: 2, words: 3, unique_words: 2, longest: 'dogs', best_round: 3 }]);
assert.ok((await db.query('select medal from jg_medals where player_id = $1', [A])).rows.some((x) => x.medal.startsWith('wordshake.')));
// nothing changes a finished one
d = await duel(g, 1, ['came'], true); assert.equal(d.game.state.r[1][1].length, 0);
// the database's scores are the game's scores, for every "Same words" choice, and a tie goes to both
const words = [...E.solve(G1, 4, new E.Dict(fs.readFileSync(root + '../word-garden/everyday.txt', 'utf8'))).keys()];
for (const same of E.SAME) for (let t = 0; t < 8; t++) {
  const pick = () => words.filter(() => Math.random() < 0.3); g = (await make({ same }, [G1])).id;
  await as(A); const a = pick(); await duel(g, 0, a, true); await as(B); d = await duel(g, 0, t ? pick() : a, true);
  const S = E.replay(d.game.state, ['Ann', 'Ben']).at(-1); assert.deepEqual(d.game.state.pts, S.scores); assert.deepEqual(d.game.winners, S.winners.map((k) => [A, B][k]));
  assert.deepEqual(E.replay(d.game.state, ['Ann', 'Ben'], 1).at(-1).scores, [...S.scores].reverse());
}
// ending it: the other wins, no stats, no more words
g = (await make()).id; await as(A); d = await duel(g, 0); await one('select jg_async_move($1, $2, $3, null, null, true, $4, true)', [g, d.game.version, json({ ...d.game.state, quit: 0 }), [B]]); d = await duel(g, 0, ['cat'], true);
assert.deepEqual(d.mine[0].w, []); assert.equal(await one('select count(*)::int from word_shake_games where id = $1', [`duel-${g}`]), 0);
assert.equal(await one(`select has_function_privilege('anon', 'word_shake_duel(uuid,int,jsonb,boolean)', 'execute')`), false);
// Bricks: both for playing, and the winner for winning
assert.equal(await one(`select count(*)::int from jg_brick_log where kind in ('game', 'win') and ref like '%duel-%'`), 3);
console.log('ok: database');
