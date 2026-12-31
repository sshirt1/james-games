// Tests supabase/secret_agents_duel.sql (📬 Secret Agents for two) with the real async_games.sql, time_limits.sql and rivals.sql in PGlite.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/secret-agents/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite(), file = (f) => fs.readFileSync(root + f, 'utf8');
const id = (c) => `00000000-0000-0000-0000-00000000000${c}`, A = id('a'), B = id('b'), C = id('c'), json = JSON.stringify;
const one = async (sql, p) => Object.values((await db.query(sql, p)).rows[0] || {})[0], as = (u) => db.exec(`set test.uid = '${u}'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false);
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben'), ('${C}', 'Cat');`);
for (const f of ['stats/supabase/async_games.sql', 'stats/supabase/time_limits.sql', 'stats/supabase/rivals.sql', 'secret-agents/supabase/secret_agents_duel.sql', 'secret-agents/supabase/secret_agents_duel.sql']) await db.exec(file(f));

const WORDS = Array.from({ length: 25 }, (_, i) => `WORD${String.fromCharCode(65 + i)}`);
const make = async (clues = 10) => { await as(A); return (await one('select jg_async_create($1, $2, $3, $4, $5, null, 72)', ['secret-agents', '🕵️ Secret Agents', [A, B], A, json({ v: 1, cfg: { pack: 'mix', clues }, words: WORDS, open: Array(25).fill(null), h: [], ph: 'clue', used: 0 })])).id; };
const sa = (g, act = null, x = {}) => one('select secret_agents_duel($1, $2, $3, $4, $5, $6)', [g, act, x.i ?? null, x.w ?? null, x.n ?? null, x.v ?? null]);
const fails = (p, re) => assert.rejects(p, re);
const cards = (map, c) => [...map].map((x, i) => (x === c ? i : -1)).filter((i) => i >= 0);

let g = await make(), d;
await as(C); await fails(sa(g)); await as(''); await fails(sa(g));
// each player gets their own map, made once: 8 agents and a double, never on the same cards as the other's
await as(A); d = await sa(g); const mA = d.map; assert.equal(d.maps, null); assert.equal((await sa(g)).map, mA);
await as(B); const mB = (await sa(g)).map;
assert.equal(cards(mA, 'a').length, 8); assert.equal(cards(mA, 'x').length, 1); assert.equal(cards(mB, 'a').length, 8); assert.equal(cards(mB, 'x').length, 1);
assert.ok([...mA].every((x, i) => x === 'n' || mB[i] === 'n'));
// nobody can read the maps but through the function, and the game's state never has them
assert.equal(await one(`select has_table_privilege('authenticated', 'secret_agents_duels', 'select')`), false);
assert.equal(await one(`select has_function_privilege('anon', 'secret_agents_duel(uuid,text,int,text,int,int)', 'execute')`), false);
assert.ok(!json(await one('select jg_async_list($1)', ['secret-agents'])).includes(mA));
// Ben can't move: it's Ann's clue first
await fails(sa(g, 'clue', { w: 'OCEAN', n: 2 }), /partner’s turn/);
await as(A);
await fails(sa(g, 'guess', { i: 0 }), /Wait for a clue/);
await fails(sa(g, 'clue', { w: 'TWO WORDS', n: 2 }), /one word/); await fails(sa(g, 'clue', { w: 'WORDA', n: 2 }), /on the board/); await fails(sa(g, 'clue', { w: 'OCEAN', n: 0 }), /number/);
await fails(sa(g, 'clue', { w: 'OCEAN', n: 2, v: 99 }), /stale/);
d = await sa(g, 'clue', { w: 'ocean', n: 2 });
assert.equal(d.game.turn, B); assert.equal(d.game.state.ph, 'guess'); assert.equal(d.game.state.left, 3); assert.equal(d.game.state.used, 1);
assert.deepEqual(d.game.state.h, [{ by: 0, w: 'OCEAN', n: 2, p: [], e: '' }]); assert.match(d.game.summary, /Ann sent you a clue: OCEAN 2/);
assert.deepEqual(await one('select moved from jg_async_games where id = $1', [g]), [A]);
// Ben guesses: his own cards can't be picked; Ann's agents keep the guessing going; a bystander ends it
await as(B);
await fails(sa(g, 'stop'), /at least one/);
await fails(sa(g, 'guess', { i: cards(mB, 'a')[0] }), /your own map/); await fails(sa(g, 'guess', { i: cards(mB, 'x')[0] }), /your own map/);
const aA = cards(mA, 'a'), none = [...mA].map((x, i) => (x === 'n' && mB[i] === 'n' ? i : -1)).filter((i) => i >= 0);
d = await sa(g, 'guess', { i: aA[0] }); assert.equal(d.game.turn, B); assert.deepEqual(d.game.state.open[aA[0]], { k: 'a', by: 1, s: 0 }); assert.equal(d.game.state.left, 2);
await fails(sa(g, 'guess', { i: aA[0] }), /face down/);
d = await sa(g, 'guess', { i: none[0] }); assert.equal(d.game.state.ph, 'clue'); assert.equal(d.game.turn, B, 'then Ben gives his clue');
assert.deepEqual(d.game.state.h[0], { by: 0, w: 'OCEAN', n: 2, p: [aA[0], none[0]], e: 'miss' }); assert.deepEqual(d.game.state.last, { i: none[0], k: 'n', by: 1 });
assert.deepEqual(await one('select moved from jg_async_games where id = $1', [g]), [A, B]);
d = await sa(g, 'clue', { w: 'TREE', n: 1 }); assert.equal(d.game.turn, A);
// Ann uses up her guesses (number + 1), then stops guessing is allowed after one
await as(A); const aB = cards(mB, 'a');
d = await sa(g, 'guess', { i: aB[0] }); d = await sa(g, 'guess', { i: aB[1] }); assert.equal(d.game.state.h[1].e, 'used'); assert.equal(d.game.turn, A); assert.equal(d.game.state.ph, 'clue');
d = await sa(g, 'clue', { w: 'FISH', n: 3 }); await as(B); d = await sa(g, 'guess', { i: aA[1] }); d = await sa(g, 'stop'); assert.equal(d.game.state.h[2].e, 'stop'); assert.equal(d.game.turn, B);
// the double agent ends it, and then both maps show
d = await sa(g, 'clue', { w: 'SKY', n: 2 }); await as(A); d = await sa(g, 'guess', { i: cards(mB, 'x')[0] });
assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.winners, []); assert.equal(d.game.state.why, 'double'); assert.deepEqual(d.maps, [mA, mB]);
await fails(sa(g, 'clue', { w: 'X', n: 1 }), /over/);

// a whole mission won together: all 16 agents; once one side's agents are all found, the other gives every clue
g = await make(12); await as(A); const MA = (await sa(g)).map; await as(B); const MB = (await sa(g)).map;
const who = [MA, MB];
let turn = 0;
for (let step = 0; step < 40; step++) {
  await as([A, B][turn]); d = await sa(g);
  if (d.game.status === 'done') break;
  const st = d.game.state;
  if (st.ph === 'clue') { d = await sa(g, 'clue', { w: `CLUE${'ABCDEFGHIJKLMNOP'[st.used]}`, n: 3 }); }
  else { const giver = who[1 - turn], todo = cards(giver, "a").filter((i) => !st.open[i]); d = await sa(g, "guess", { i: todo[0] }); }
  turn = [A, B].indexOf(d.game.turn); if (turn < 0) break;
}
assert.equal(d.game.status, 'done'); assert.deepEqual(d.game.winners, [A, B]); assert.equal(d.game.state.why, 'all'); assert.match(d.game.summary, /together/);
// running out of clues
g = await make(8); await as(A); const NA = (await sa(g)).map; await as(B); const NB = (await sa(g)).map;
for (let c = 0; c < 8; c++) {   // one agent found for each clue, then they stop
  const [gv, gs, map] = c % 2 ? [B, A, NB] : [A, B, NA]; await as(gv); await sa(g, 'clue', { w: `MISS${'ABCDEFGH'[c]}`, n: 2 });
  await as(gs); await sa(g, 'guess', { i: cards(map, 'a')[c >> 1] }); d = await sa(g, 'stop');
}
assert.equal(d.game.status, 'done'); assert.equal(d.game.state.why, 'clues'); assert.deepEqual(d.game.winners, []);
// time running out: nobody wins, and it isn't counted
g = await make(); await as(A); await sa(g, 'clue', { w: 'LATE', n: 1 }); await as(B); await sa(g);   // (Ben looked, but never moved: the game would just go)
await db.query(`update jg_async_games set moved = players, deadline = now() - interval '1 hour' where id = $1`, [g]);
await one('select jg_async_expire()');
d = await db.query('select status, winners, state from jg_async_games where id = $1', [g]).then((r) => r.rows[0]);
assert.equal(d.status, 'done'); assert.deepEqual(d.winners, []); assert.equal(d.state.late, true); assert.equal(d.state.quit, 1);
// ⚔️ records: missions won and lost together, not in the all-games line
await as(A); const rv = await one('select jg_rivals($1)', ['secret-agents']);
assert.deepEqual(rv.map((r) => [r.id, r.w, r.l]), [[B, 1, 2]]);
assert.ok(!(await one('select jg_rivals()')).some((r) => r.game === '*'));
console.log('ok: database');
