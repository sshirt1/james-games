// Tests supabase/letter_lists_duel.sql (📬 team challenges) with the real letter_lists.sql, async_games.sql, time_limits.sql, rivals.sql,
// guests.sql, medals.sql and bricks.sql in PGlite, with small stand-ins for the accounts. Also checks keys() in duel.js against the engine.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/letter-lists/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname, db = new PGlite();
globalThis.window = globalThis; createRequire(import.meta.url)('../engine.js');   // window.LetterListsEngine, for duel.js
const { keys, makeRounds } = await import('../duel.js'); delete globalThis.window;   // (PGlite takes a window for a browser)
const id = (c) => `00000000-0000-0000-0000-00000000000${c}`, A = id('a'), B = id('b'), C = id('c'), json = JSON.stringify;
const one = async (sql, p) => Object.values((await db.query(sql, p)).rows[0] || {})[0], as = (u) => db.exec(`set test.uid = '${u}'`), file = (f) => fs.readFileSync(root + f, 'utf8');
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false, guest boolean default false);
create function jg_is_friend(p uuid, q uuid) returns boolean language sql as $$ select true $$; create function jg_can_see(p uuid) returns boolean language sql as $$ select true $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$; create function jg_am_owner() returns boolean language sql as $$ select false $$;
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cat');`);
for (const f of ['../stats/supabase/async_games.sql', '../stats/supabase/time_limits.sql', '../stats/supabase/rivals.sql', 'supabase/letter_lists.sql', '../stats/supabase/guests.sql']) await db.exec(file(f));
// the live functions as they were before this change (without letter-lists), so the patching at the end of the file is tested too
await db.exec(file('../stats/supabase/rivals.sql').replace(", 'letter-lists'", ''));
await db.exec(file('../stats/supabase/time_limits.sql').replace(", 'letter-lists')", ')'));
await db.exec(file('../stats/supabase/guests.sql').replace(", 'letter-lists')", ')'));
for (const f of ['supabase/letter_lists_duel.sql', 'supabase/letter_lists_duel.sql', '../stats/supabase/medals.sql', '../stats/supabase/bricks.sql']) await db.exec(file(f));
for (const f of ['jg_rivals', 'jg_async_offer', 'jg_async_expire']) assert.ok((await one('select pg_get_functiondef(oid) from pg_proc where proname = $1', [f])).includes("'letter-lists'"), `${f} takes letter-lists`);

// keys(): the same word matches however it's written, a wrong letter never does
const cat = { id: 'animals' }, k = (t) => keys(cat, 'B', t), meet = (a, b) => k(a).some((x) => k(b).includes(x));
assert.ok(meet('Bear', 'bears')); assert.ok(meet('The Bear', 'BEAR')); assert.ok(meet('Butterfly', 'butterflys')); assert.ok(meet('Big Bear', 'bigbear'));
assert.ok(meet('Baboon', 'babon'));   // a small slip the game knows
assert.ok(!meet('Bear', 'Bat')); assert.deepEqual(k('Cat'), []); assert.deepEqual(k(''), []); assert.ok(k('Bumblezorp').length > 0);   // a word the game doesn't know still counts
assert.ok(keys({ id: 'foods' }, 'P', 'pies').some((x) => keys({ id: 'foods' }, 'P', 'Pie').includes(x)));
const cfg = { rounds: 2, count: 6, time: 60, packs: ['easy'] }, rs = makeRounds(cfg);
assert.equal(rs.length, 2); assert.equal(rs[0].c.length, 6); assert.notEqual(rs[0].L, rs[1].L); assert.ok(rs.every((r) => /^[A-Z]$/.test(r.L) && r.c.every((c) => c.length === 3)));

const R = [{ L: 'B', c: [['animals', '🐾', 'Animals'], ['foods', '🍕', 'Foods'], ['colors', '🎨', 'Colors']] }, { L: 'C', c: [['animals', '🐾', 'Animals'], ['foods', '🍕', 'Foods'], ['colors', '🎨', 'Colors']] }];
const make = () => one('select jg_async_create($1, $2, $3, $4, $5)', ['letter-lists', '📝 Letter Lists', [A, B], B, json({ v: 1, cfg: { rounds: 2, count: 3, time: 60, packs: ['easy'] }, rs: R, c: [0, 0], r: [], sc: 0 })]);
const pack = (n, list) => list.map((t, i) => ({ a: t, k: keys({ id: R[n].c[i][0] }, R[n].L, t) }));
const duel = (g, n = null, a = null, done = false) => one('select letter_lists_duel($1, $2, $3, $4)', [g, n, a && json(a), done]);
await as(A); let g = (await make()).id, d;
await as(C); await assert.rejects(duel(g)); await as(''); await assert.rejects(duel(g));
// a round starts once (its clock with it), and the next one waits for it
await as(A); d = await duel(g); assert.deepEqual(d.mine, []); d = await duel(g, 1); assert.deepEqual(d.mine, []);
d = await duel(g, 0); const s = d.mine[0].s; assert.ok(Math.abs(d.now - s) < 1000); d = await duel(g, 0); assert.equal(d.mine[0].s, s);
d = await duel(g, 0, pack(0, ['Bear', 'Banana', 'Blue'])); assert.deepEqual(d.mine[0].a, ['Bear', 'Banana', 'Blue']);
// keys that don't start with the letter, or aren't words, are dropped; long answers are cut
d = await duel(g, 0, [{ a: 'Bear', k: ['bear', 'cat', 'b@d', 'x'.repeat(50)] }, { a: 'x'.repeat(60), k: [] }]); assert.deepEqual(d.mine[0].k, [['bear'], [], []]); assert.equal(d.mine[0].a[1].length, 40);
await assert.rejects(duel(g, 2)); await assert.rejects(duel(g, 0, 'Bear'));
d = await duel(g, 0, pack(0, ['Bears', 'Bagel', 'Brown']), true); assert.deepEqual(d.game.state.c, [1, 0]); assert.deepEqual(d.game.state.r, []);
d = await duel(g, 0, pack(0, ['Bat', 'Bun', 'Black']), true); assert.deepEqual(d.mine[0].a, ['Bears', 'Bagel', 'Brown']);   // a finished round changes no more
// Ben sees that a round is done, but none of the answers
await as(B); d = await duel(g); assert.ok(!json(d).includes('Bagel')); assert.ok(!json(await one('select jg_async_list($1)', ['letter-lists'])).includes('Bagel'));
assert.equal(await one(`select has_table_privilege('authenticated', 'letter_lists_duels', 'select')`), false);
// Ben finishes round 1: it shows to both, with the matches
await duel(g, 0); d = await duel(g, 0, pack(0, ['the bear', 'Banana', 'blue']), true);
assert.deepEqual(d.game.state.r, [{ a: [['Bears', 'Bagel', 'Brown'], ['the bear', 'Banana', 'blue']], m: [1, 0, 0], pts: 1 }]); assert.equal(d.game.state.sc, 1); assert.equal(d.game.status, 'active');
assert.match(d.game.summary, /Ben finished round 1: you matched 1/);
// round 2: Ben first this time; blank and wrong-letter answers never match
await duel(g, 1); d = await duel(g, 1, pack(1, ['Cat', 'Bread', 'Cyan']), true); assert.equal(d.game.turn, A); assert.equal(d.game.state.r.length, 1);
await db.query(`update jg_async_games set created_at = now() - interval '1 hour' where id = $1`, [g]);   // (a game over in seconds pays no Bricks)
await as(A); await duel(g, 1); d = await duel(g, 1, pack(1, ['cats', 'Bread', '']), true);
assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.winners, []); assert.equal(d.game.state.sc, 2); assert.deepEqual(d.game.state.r[1].m, [1, 0, 0]); assert.match(d.game.summary, /matched 2 answers together/);
// stats (a team game), medals and Bricks
assert.deepEqual((await db.query('select team, mode, players, cats, rounds from letter_lists_games where id = $1', [`duel-${g}`])).rows, [{ team: true, mode: 'match', players: 2, cats: 3, rounds: 2 }]);
assert.deepEqual((await db.query('select seat, score, place, good, matches, best_round from letter_lists_game_players where game_id = $1 order by seat', [`duel-${g}`])).rows,
  [{ seat: 0, score: 2, place: 1, good: 4, matches: 2, best_round: 1 }, { seat: 1, score: 2, place: 1, good: 5, matches: 2, best_round: 1 }]);
assert.ok(await one(`select count(*)::int from jg_brick_log where ref like '%duel-%'`) >= 2);
d = await duel(g, 1, pack(1, ['Crab']), true); assert.equal(d.game.state.sc, 2);   // nothing changes a finished one
// ⚔️ records leave it out
await as(A); assert.deepEqual((await one('select jg_rivals($1)', ['letter-lists'])), []);
// stopping it: no winner, no stats
g = (await make()).id; d = await duel(g, 0); await one('select jg_async_move($1, $2, $3, null, null, true, $4, true)', [g, d.game.version, json({ ...d.game.state, quit: 0 }), [B]]);
assert.deepEqual((await one('select jg_async_get($1)', [g])).winners, []); d = await duel(g, 0, pack(0, ['Bear']), true); assert.deepEqual(d.mine[0].a, []);
assert.equal(await one('select count(*)::int from letter_lists_games where id = $1', [`duel-${g}`]), 0);
// ⏰ time runs out: whoever finished fewer rounds ran out of time, and nobody wins
g = (await make()).id; await duel(g, 0, pack(0, ['Bear']), true); await as(B); await duel(g, 0, pack(0, ['Bear']), true);
await db.query(`update jg_async_games set deadline = now() - interval '1 minute' where id = $1`, [g]); await one('select jg_async_expire()');
d = await one('select jg_async_get($1)', [g]); assert.equal(d.status, 'done'); assert.deepEqual(d.winners, []); assert.equal(d.state.late, true); assert.equal(d.state.quit, -1); assert.equal(d.summary, '⏰ Time ran out for both of you.');
assert.equal(await one(`select has_function_privilege('anon', 'letter_lists_duel(uuid,int,jsonb,boolean)', 'execute')`), false);
// 🔗 a link: whoever takes it plays the same lists with Ann
await as(A); const tok = await one('select jg_async_offer($1, $2, $3, $4, $5)', ['letter-lists', '📝 Letter Lists', json({ v: 1, cfg: { rounds: 2, count: 3, time: 60, packs: ['easy'] }, rs: R, c: [0, 0], r: [], sc: 0 }), 'Team up!', 72]);
await as(C); g = (await one('select jg_async_offer_take($1)', [tok])).id; d = await duel(g, 0, pack(0, ['Bear']), true); assert.deepEqual(d.game.state.c, [1, 0]);
// 🔁 a match: one letter a round, each its own row with state.match; 🏁 End match stops a round for nobody
await db.exec(file('../stats/supabase/matches.sql'));
const mround = (n, tot) => one('select jg_async_create($1, $2, $3, $4, $5)', ['letter-lists', '📝 Letter Lists', [A, B], B, json({ v: 1, cfg: { rounds: 1, count: 3, time: 60, level: 'medium', packs: ['easy', 'hard'] }, rs: [R[0]], c: [0, 0], r: [], sc: 0, tot, match: { id: 'm1', n, w: [0, 0], t: 0, at: '2027-01-01' } })]);
assert.equal(makeRounds({ rounds: 1, count: 6, time: 60, packs: ['easy', 'hard'] }).length, 1);
await as(A); g = (await mround(0, 0)).id; await duel(g, 0, pack(0, ['Bear', 'Bun', 'Blue']), true); await as(B); d = await duel(g, 0, pack(0, ['Bears', 'Bagel', 'Blue']), true);
assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.winners, []); assert.equal(d.game.state.sc, 2); assert.equal(d.game.state.match.id, 'm1');
assert.equal(await one('select rounds from letter_lists_games where id = $1', [`duel-${g}`]), 1);
g = (await mround(1, 2)).id; await assert.rejects(mround(1, 2));   // one row for each round of a match
await as(A); await duel(g, 0, pack(0, ['Bear'])); await as(B); d = await one('select jg_async_end($1)', [g]);
assert.equal(d.status, 'done'); assert.deepEqual(d.winners, []); assert.equal(d.state.ended, 1); assert.equal(await one('select count(*)::int from letter_lists_games where id = $1', [`duel-${g}`]), 0);
await as(A); d = await duel(g, 0, pack(0, ['Bear']), true); assert.equal(d.game.state.c[0], 0);   // nothing more once it's ended
assert.deepEqual((await one('select jg_rivals($1)', ['letter-lists'])), []);
console.log('ok: database');
