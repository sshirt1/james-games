// Tests 🔁 ongoing matches (stats/supabase/matches.sql) in PGlite, on the database as it was before (the files at git HEAD~
// are what's live) and on the files as they are now, and the match lines in pinochle/js/match.js.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/matches.test.mjs [old]
// With "old" the SQL files come from git's main branch (the live database before matches.sql), so the patches are tried on them.
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, old = process.argv[2] === 'old';
const sql = (f) => (old ? execSync(`git -C ${root} show origin/main:${f}`, { encoding: 'utf8', maxBuffer: 1e7 }) : fs.readFileSync(root + f, 'utf8'));
const db = new PGlite(), id = (c) => `00000000-0000-0000-0000-0000000000${c}`, [A, B, C] = ['0a', '0b', '0c'].map(id);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const as = (u) => db.exec(`set test.uid = '${u}'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table auth.users (id uuid primary key, email text);
create table pinochle_players (id uuid primary key, name text not null, avatar jsonb, hidden boolean not null default false);`);
for (const [u, n] of [[A, 'Ann'], [B, 'Ben'], [C, 'Cal']]) await db.query('insert into pinochle_players (id, name) values ($1, $2)', [u, n]);
await db.exec(sql('stats/supabase/async_games.sql'));
await db.exec(sql('stats/supabase/time_limits.sql'));
await db.exec(sql('stats/supabase/rivals.sql'));
// 🧱 just what jg_brick_duel() needs: the rules, and a log of what it pays
await db.exec(`create table jg_brick_rules (key text primary key, n int not null, note text not null);
insert into jg_brick_rules values ('game', 5, ''), ('win', 5, '');
create table paid (p uuid, kind text, n int, ref text);
create function jg_brick_rule(k text) returns int language sql stable as $$ select coalesce((select n from public.jg_brick_rules where key = k), 0) $$;
create function jg_brick_play(p uuid) returns void language sql as $$ select $$;
create function jg_give_bricks(p uuid, p_kind text, p_n int, p_ref text, p_capped boolean default true) returns int language sql as $$ insert into public.paid values (p, p_kind, p_n, p_ref) returning p_n $$;`);
const duelFn = sql('stats/supabase/bricks.sql').match(/create or replace function public\.jg_brick_duel\(\)[\s\S]*?\nend \$\$;/)[0];
await db.exec(duelFn + '\ncreate trigger jg_bricks after update of status on public.jg_async_games for each row execute function public.jg_brick_duel();');
for (let i = 0; i < 2; i++) await db.exec(fs.readFileSync(root + 'stats/supabase/matches.sql', 'utf8'));   // safe to run again

const m = (n, w = [0, 0], t = 0) => ({ id: 'match1', n, w, t, at: '2026-12-31' });
const make = async (players, state, turn = players[0], game = 'bonus-round') => (await one('select jg_async_create($1, $2, $3, $4, $5, null, 72)', [game, game, players, turn, state])).id;
const move = (g, state, turn, done = false, winners = null, resign = false) => one('select jg_async_move($1, (select version from jg_async_games where id = $1), $2, $3, null, $4, $5, $6)', [g, state, turn, done, winners, resign]);
const row = (g) => db.query('select status, winners, turn, state, summary, version from jg_async_games where id = $1', [g]).then((r) => r.rows[0]);
const late = (g) => db.query(`update jg_async_games set deadline = now() - interval '1 hour' where id = $1`, [g]);
const rec = async (u, game = 'bonus-round') => { await as(u); const r = (await one('select jg_rivals($1)', [game]))[0]; return r ? [r.w, r.l, r.t] : [0, 0, 0]; };

// ---- round 1: Ann starts, Ben plays, Ben wins it
await as(A);
const r1 = await make([A, B], { v: 1, o: { rounds: 1 }, r: [], match: m(0) });
await move(r1, { v: 1, o: { rounds: 1 }, r: [1], match: m(0) }, B);
await as(B); await move(r1, { v: 1, o: { rounds: 1 }, r: [1], match: m(0) }, null, true, [B]);
assert.deepEqual(await rec(A), [0, 1, 0], 'every round counts by itself');
assert.deepEqual((await db.query('select kind, n from paid order by kind')).rows, [{ kind: 'game', n: 2 }, { kind: 'game', n: 2 }, { kind: 'win', n: 2 }], 'a round pays the smaller round amounts');
// lists without states carry the match
await as(A); const listed = (await one('select jg_async_list(null)')).find((g) => g.id === r1);
assert.equal(listed.state, undefined); assert.equal(listed.match.id, 'match1'); assert.equal(listed.match.end, null);

// ---- round 2 is made straight away; two of the same round can't be
await as(B);
const r2 = await make([A, B], { v: 1, o: { rounds: 1 }, r: [], match: m(1, [0, 1]) }, B);
await assert.rejects(make([A, B], { v: 1, o: { rounds: 1 }, r: [], match: m(1, [0, 1]) }, B), /duplicate|unique/);
// nobody plays it: it just goes, nobody loses, and the match is quiet
await late(r2); await one('select jg_async_expire()');
assert.equal(await row(r2), undefined); assert.deepEqual(await rec(A), [0, 1, 0]);

// ---- picked up again (round 2 again), Ben starts it and stops: Ben loses that round by time-out
await as(B); const r2b = await make([A, B], { v: 1, o: { rounds: 1 }, r: [], match: m(1, [0, 1]) }, B);
await move(r2b, { v: 1, o: { rounds: 1 }, r: [{ s: [null, 1] }], match: m(1, [0, 1]) }, B);
await late(r2b); await one('select jg_async_expire()');
let x = await row(r2b); assert.equal(x.status, 'done'); assert.deepEqual(x.winners, [A]); assert.equal(x.state.late, true);
assert.deepEqual(await rec(A), [1, 1, 0]);
// a "next round" with a made-up match nobody played before is treated like any new challenge: gone, as never accepted
await as(C); const fake = await make([C, A], { v: 1, r: [], match: { id: 'nope', n: 5, w: [0, 0], t: 0 } }, C);
await move(fake, { v: 1, r: [1], match: { id: 'nope', n: 5, w: [0, 0], t: 0 } }, A); await late(fake); await one('select jg_async_expire()');
assert.equal(await row(fake), undefined);

// ---- round 3: 🏁 End match half way: counts for nobody, pays nothing
await as(A); const paid = await one('select count(*)::int from paid');
const r3 = await make([A, B], { v: 1, o: { rounds: 1 }, r: [], match: m(2, [1, 1]) }, A);
await move(r3, { v: 1, o: { rounds: 1 }, r: [1], match: m(2, [1, 1]) }, B);
await as(B); const e = await one('select jg_async_end($1)', [r3]);   // Ben ends it while it's his turn... or not: anyone can
assert.equal(e.status, 'done'); assert.equal(e.state.ended, 1); assert.equal(e.state.quit, 1); assert.equal(e.winners, null); assert.equal(e.summary, 'Ben ended the match.');
assert.deepEqual(await rec(A), [1, 1, 0], 'the stopped round counts for nobody'); assert.deepEqual(await rec(B), [1, 1, 0]);
assert.equal(await one('select count(*)::int from paid'), paid, 'and pays nothing');
await as(A); assert.equal((await one('select jg_async_list(null)')).find((g) => g.id === r3).match.end, 1);
// ---- End match on a quiet match: the finished round still counts
await as(A); const e2 = await one('select jg_async_end($1)', [r2b]);
assert.equal(e2.state.ended, 0); assert.deepEqual(e2.winners, [A]); assert.deepEqual(await rec(A), [1, 1, 0]);
await as(C); await assert.rejects(db.query('select jg_async_end($1)', [r2b]), /isn't here/);
assert.equal(await one(`select has_function_privilege('anon', 'jg_async_end(uuid)', 'execute')`), false);

// ---- old best-of challenges are as before: never accepted goes, a time-out loses, End the challenge gives the friend the win
await as(A); const o1 = await make([A, B], { v: 1, o: { rounds: 5 }, r: [] });
await move(o1, { v: 1, o: { rounds: 5 }, r: [1] }, B); await late(o1); await one('select jg_async_expire()'); assert.equal(await row(o1), undefined);
const o2 = await make([A, B], { v: 1, o: { rounds: 5 }, r: [] }, A, 'cryptograms');
await move(o2, { v: 1, o: { rounds: 5 }, r: [1] }, B); await as(B); await move(o2, { v: 1, o: { rounds: 5 }, r: [1, 2], quit: 1 }, null, true, [A], true);
assert.deepEqual(await rec(A, 'cryptograms'), [1, 0, 0]);
assert.equal((await db.query(`select count(*)::int as n from paid where ref = 'a:' || $1`, [o2])).rows[0].n, 0, 'one round, no match: no Bricks, as before');
console.log(`ok: matches${old ? ' (patched on the old files)' : ''}`);

// ---- the words (match.js)
if (!old) {
  const src = fs.readFileSync(root + 'pinochle/js/match.js', 'utf8').replace(/^import .*$/gm, '');
  const M = await import(`data:text/javascript,${encodeURIComponent(src)}`);
  const P = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Ben' }], g = (n, w, status, winners, extra = {}) => ({ id: `g${n}`, players: P, status, winners, updatedAt: new Date(Date.now() - 1000 * (9 - n)).toISOString(), state: { match: { id: 'x', n, w, t: 0, at: '2026-12-31' }, ...extra } });
  const rounds = [g(0, [0, 0], 'done', ['b']), g(1, [0, 1], 'done', ['a']), g(2, [1, 1], 'active', null)];
  assert.deepEqual(M.tally(rounds[1]), { id: 'x', n: 2, w: [1, 1], t: 0, at: '2026-12-31' });
  assert.deepEqual(M.tally(g(3, [1, 1], 'done', ['a', 'b'])).t, 1, 'a tie');
  assert.deepEqual(M.tally(g(3, [1, 1], 'done', null, { ended: 0 })).n, 3, 'a stopped round adds nothing');
  assert.deepEqual(M.nextMatch(rounds[1]), { id: 'x', n: 2, w: [1, 1], t: 0, at: '2026-12-31' });
  const shown = M.matchRows([...rounds, { id: 'old', players: P, status: 'active', state: { r: [] } }]);
  assert.deepEqual(shown.map((r) => r.id), ['g2', 'old'], 'one row a match: its newest round');
  assert.equal(M.scoreText({ w: [4, 3], t: 0 }, 0, 'Ben'), 'You lead 4–3'); assert.equal(M.scoreText({ w: [4, 3], t: 1 }, 1, 'Ann'), 'Ann leads 4–3, 1 tie');
  assert.equal(M.scoreText({ w: [2, 2], t: 0 }, 0, 'Ben'), 'Even at 2–2');
  assert.equal(M.cheer(10), '🎉 10 rounds together!'); assert.equal(M.cheer(11), ''); assert.equal(M.cheer(25), '🎉 25 rounds together!');
  assert.equal(M.ended(g(3, [1, 1], 'done', null, { ended: 1 })), 1); assert.equal(M.ended({ match: { end: 0 } }), 0); assert.equal(M.ended(rounds[0]), null);
  console.log('ok: match words');
}
