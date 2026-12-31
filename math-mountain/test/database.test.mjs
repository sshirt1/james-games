// Tests math-mountain/supabase/math_mountain.sql in PGlite: the database must agree with engine.js on every problem it makes,
// turn away made-up ones, and pay math Bricks only as the rules say.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/math-mountain/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import * as E from '../engine.js';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite();
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
const [A, B] = ['a', 'b'].map((x) => `00000000-0000-0000-0000-00000000000${x}`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text); insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');
create table jg_medal_defs (id text primary key, tier int); create table jg_medals (player_id uuid, medal text, early boolean default false);
create function jg_is_friend(a uuid, b uuid) returns boolean language sql as $$ select false $$; create function jg_am_owner() returns boolean language sql as $$ select false $$;`);
await db.exec(fs.readFileSync(root + 'stats/supabase/bricks.sql', 'utf8'));
const sql = fs.readFileSync(root + 'math-mountain/supabase/math_mountain.sql', 'utf8'); await db.exec(sql); await db.exec(sql);   // safe to run again

// 1. every problem the game makes is a real one to the database, and both agree on the answer
const R = E.rng(11); let n = 0;
for (const t of E.TOPICS) for (let tier = 1; tier <= 3; tier++) for (let i = 0; i < 120; i++) {
  const p = E.make(t.id, tier, R), args = [p.t, p.op, p.a, p.b];
  assert.equal(await one('select math_mountain_grade($1)', [p.t]), t.g, p.t);
  assert.equal(await one('select math_mountain_check($1,$2,$3,$4,$5)', [...args, E.clean(p.ans)]), true, `right: ${JSON.stringify(p)}`);
  const off = p.op === 'divr' ? p.ans.replace(/R(\d+)/, (_, r) => `R${+r + 1}`) : E.add(p.ans, '1');
  assert.equal(await one('select math_mountain_check($1,$2,$3,$4,$5)', [...args, off]), false, `wrong: ${JSON.stringify(p)} ${off}`); n++;
}
// 2. made-up problems don't count: too easy for the topic, the wrong kind, or junk
for (const [t, op, a, b] of [['decmul', 'mul', '1', '1'], ['decmul', 'add', '0.5', '0.5'], ['powers', 'pow', '20', '2'], ['times', 'mul', '13', '13'], ['divdec', 'div', '1', '3'], ['count', 'n', '1e3', '0'], ['nope', 'add', '1', '1'], ['decdiv', 'div', '1', '3']])
  assert.equal(await one('select math_mountain_check($1,$2,$3,$4,$5)', [t, op, a, b, '1']), null, `${t} ${a} ${op} ${b}`);
assert.equal(await one(`select math_mountain_check('longdiv','divr','94','6','15R4')`), true);
assert.equal(await one(`select math_mountain_check('decadd','add','0.1','0.2','.3')`), false);   // the page cleans answers first ('0.3')
assert.equal(await one(`select math_mountain_check('decadd','add','0.1','0.2','0.30')`), true);

// 3. Bricks
const round = (t, items, mastered = [], warm = false) => one('select math_mountain_report($1, $2, $3, $4)', [t, JSON.stringify(items), mastered, warm]);
const bricks = async (id) => (await one('select balance - 300 from jg_bricks where player_id = $1', [id])) ?? 0;
const wait = () => db.exec(`update math_mountain_players set last_at = now() - interval '1 minute'`);
const make = (t, k = 8, tier = 3) => Array.from({ length: k }, () => { const p = E.make(t, tier, R); return [p.t, p.op, p.a, p.b, E.clean(p.ans)]; });
await as(A);
assert.deepEqual(await round('decmul', make('decmul')), { right: 8, counted: 8 }); assert.equal(await bricks(A), 8);
assert.deepEqual(await round('decmul', make('decmul')), { right: 8, counted: 8 }); assert.equal(await bricks(A), 8, 'too quick: no Bricks');
await wait(); const bad = make('decmul').map((x) => [...x.slice(0, 4), '0']); await round('decmul', bad); assert.equal(await bricks(A), 8, 'wrong answers pay nothing');
await wait(); await round('decmul', [...make('decmul', 4), ['times', 'mul', '2', '3', '6']]); assert.equal(await bricks(A), 12, 'only the round\'s own topic');
// a topic pays 10 + 5 × grade in all: decmul (5th grade) pays 35
for (let i = 0; i < 4; i++) { await wait(); await round('decmul', make('decmul', 12)); }
assert.equal(await bricks(A), 35); assert.equal(await one(`select paid from math_mountain_topics where player_id = $1 and topic = 'decmul'`, [A]), 35);
// 50 a day: decdiv pays 35 too, but only 15 are left today
for (let i = 0; i < 4; i++) { await wait(); await round('decdiv', make('decdiv', 12)); }
assert.equal(await bricks(A), 50); assert.equal(await one(`select day_n from math_mountain_players where player_id = $1`, [A]), 50);
assert.equal(await one(`select day from jg_bricks where player_id = $1`, [A]), null, 'not counted in the site\'s own 100');
// a new day: Ben placed into 6th grade gets nothing for kindergarten, but 5th grade still pays
await as(B); await db.query('select math_mountain_place(6)'); await db.query('select math_mountain_place(2)');
assert.equal(await one(`select placed from math_mountain_players where player_id = $1`, [B]), 6, 'only goes up');
await round('add10', make('add10', 8, 2)); assert.equal(await bricks(B), 0);
await wait(); await round('decdiv', make('decdiv', 8)); assert.equal(await bricks(B), 8);
// mastering a topic raises the frontier: Ben masters negadd (7th grade), so 5th grade stops paying
await wait(); await round('negadd', make('negadd', 12), ['negadd']); await wait(); await round('negadd', make('negadd', 12)); const was = await bricks(B);
assert.equal(await one(`select mastered_at is not null from math_mountain_topics where player_id = $1 and topic = 'negadd'`, [B]), true);
await wait(); await round('decdiv', make('decdiv', 8)); assert.equal(await bricks(B), was, 'below the frontier');
// ☀️ the warm-up: mixed topics, 5 more once a day with 4 of 5 right
await wait(); const before = await bricks(B); await round('warmup', [...make('powers', 4), ['powers', 'pow', '3', '2', '8']], [], true);
assert.equal(await bricks(B), before + 4 + 5); await wait(); await round('warmup', make('powers', 5), [], true); assert.equal(await bricks(B), before + 4 + 5 + 5, 'warm-up bonus once a day');
// signed out, guests' junk and too many items
await as(''); assert.equal(await round('decmul', make('decmul')), null);
await as(A); await assert.rejects(round('decmul', make('decmul', 13)));
assert.equal(await one(`select has_function_privilege('anon', 'math_mountain_report(text,jsonb,text[],boolean)', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('authenticated', 'math_mountain_report(text,jsonb,text[],boolean)', 'execute')`), true);
assert.equal(await one(`select has_function_privilege('authenticated', 'math_mountain_check(text,text,text,text,text)', 'execute')`), false);
console.log(`✅ math_mountain.sql agrees with engine.js on ${n} problems, and pays Bricks by the rules`);
