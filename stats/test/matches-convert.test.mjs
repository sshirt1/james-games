// Tests 🔁 stats/supabase/matches_convert.sql in PGlite: best-of challenges still being played become ongoing matches, the rounds
// already played become finished rounds with the winners the games' own rules give (duel.js, turns-rules.js), and the rest plays on.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/matches-convert.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, sql = (f) => fs.readFileSync(root + f, 'utf8');
const mod = async (f, cut) => { let s = sql(f).replace(/^import .*$/gm, ''); if (cut) s = s.split(cut)[0]; return import(`data:text/javascript,${encodeURIComponent(s)}`); };
const D = await mod('pinochle/js/duel.js', 'const CSS'), T = await mod('pinochle/js/turns-rules.js'), M = await mod('pinochle/js/match.js');

const db = new PGlite(), id = (c) => `00000000-0000-0000-0000-0000000000${c}`, [A, B, C] = ['0a', '0b', '0c'].map(id);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const as = (u) => db.exec(`set test.uid = '${u}'; set test.anon = 'false'`);
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('is_anonymous', false) $$;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz, raw_user_meta_data jsonb default '{}');
create table auth.identities (user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);
create table pinochle_players (id uuid primary key references auth.users (id) on delete cascade, name text not null, avatar jsonb, hidden boolean not null default false, created_at timestamptz default now());
create table jg_player_days (player_id uuid, day date, game text, n int);`);
for (const [u, n] of [[A, 'Ann'], [B, 'Ben'], [C, 'Cal']]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [u, `${n.toLowerCase()}@x.app`]);
  await db.query('insert into pinochle_players (id, name) values ($1, $2)', [u, n]);
}
await db.exec(sql('stats/supabase/change_name.sql').replace(/[\s\S]*?(create or replace function public\.jg_name_email)/, '$1'));
for (const f of ['async_games', 'time_limits', 'rivals', 'guests']) await db.exec(sql(`stats/supabase/${f}.sql`));
await db.exec(`create table jg_brick_rules (key text primary key, n int not null, note text not null);
insert into jg_brick_rules values ('game', 5, ''), ('win', 5, '');
create table paid (p uuid, kind text, n int, ref text);
create function jg_brick_rule(k text) returns int language sql stable as $$ select coalesce((select n from public.jg_brick_rules where key = k), 0) $$;
create function jg_brick_play(p uuid) returns void language sql as $$ select $$;
create function jg_give_bricks(p uuid, p_kind text, p_n int, p_ref text, p_capped boolean default true) returns int language sql as $$ insert into public.paid values (p, p_kind, p_n, p_ref) returning p_n $$;`);
await db.exec(sql('stats/supabase/bricks.sql').match(/create or replace function public\.jg_brick_duel\(\)[\s\S]*?\nend \$\$;/)[0] + '\ncreate trigger jg_bricks after update of status on public.jg_async_games for each row execute function public.jg_brick_duel();');
await db.exec(sql('stats/supabase/matches.sql'));

// ---- challenges from before, as their pages made them
const make = async (game, players, turn, state) => { await as(players[0]); const g = (await one('select jg_async_create($1, $2, $3, $4, $5, null, 72)', [game, game, players, turn, state])).id; await db.query('update jg_async_games set version = 4, moved = players where id = $1', [g]); return g; };
const rnd = (z, by, t) => ({ z, by, s: [1, 1], t });
// the screenshot: Cryptograms best of 5 with Mum, 1–1, round 3 not started, Ann's turn
const cr = await make('cryptograms', [A, B], A, { v: 1, o: { rounds: 5, diff: 'easy' }, sn: ['a', 'b'], r: [rnd('q1', 0, [24300, 22700]), rnd('q2', 1, [11200, 18700])] });
// Bonus Round with a 30-second head start for Ben, round 2 half played (Ann has finished, Ben's turn)
const bo = await make('bonus-round', [A, B], B, { v: 1, o: { rounds: 3, hs: 30, hb: 1 }, sn: ['', ''], r: [rnd('p1', 0, [40000, 60000]), { z: 'p2', by: 1, s: [5, null], t: [33000, null] }] });
// Two Truths best of 3: one pair done (Ann 4 – Ben 2), and Ann's next one waiting for Ben's guess
const tt = await make('two-truths', [A, B], B, { v: 1, t: 'turns', o: { rounds: 3 }, r: [{ by: 0, d: 'a', a: 1, p: [1, 2] }, { by: 1, d: 'b', a: 2, p: [3, 0] }, { by: 0, d: 'c', a: null, p: null }] });
const df = await make('daily-five', [A, B], B, { v: 1, w: ['apple', 'bread', 'crane', 'dwell', 'eager'], c: [5, 2] });
const ws = await make('word-shake', [A, C], C, { v: 1, cfg: { size: 4, time: 120, rounds: 3, minLen: 3 }, grids: [['a'], ['b'], ['c']], c: [1, 0] });
const team = await make('two-truths', [A, B], B, { v: 1, t: 'turns', m: 'ten', o: { rounds: 3 }, r: [{ by: 0, d: 'a', a: null, p: null }] });
const wg = await make('word-garden', [A, B], B, { v: 1, board: [] });
const doneOld = await make('calc-quest', [A, B], A, { v: 1, o: { rounds: 3 }, r: [] }); await db.query(`update jg_async_games set status = 'done', turn = null, winners = array[$1::uuid] where id = $2`, [A, doneOld]);
const already = await make('calc-quest', [A, C], A, { v: 1, o: { rounds: 1 }, r: [], match: { id: 'm', n: 3, w: [2, 1], t: 0, at: '2026-12-31' } });
// many one-round rows, to check the winners against duel.js's own rule (give-ups, ties and head starts)
const cases = []; for (let i = 0; i < 40; i++) {
  const t = [0, 1].map(() => [-1, 0, 5000, 20000, 30000, 45000, 45000][Math.floor(Math.random() * 7)]), o = { rounds: 3, ...(i % 3 ? { hs: [15, 30, 60][i % 3], hb: i % 2 } : {}) };
  cases.push({ g: await make('treat-tray', [A, B], A, { v: 1, o, sn: ['', ''], r: [rnd('x', 0, t)] }), want: D.roundWinner({ t }, o) });
}
// 🔗 links nobody took yet
await as(A); const link = await one('select jg_async_offer($1, $2, $3, $4, 72)', ['comet-keys', '☄️ Comet Keys', { v: 1, o: { rounds: 5, len: 'short' }, sn: ['', ''], r: [] }, 'Ann challenged you']);
const token = String(link.url || link.token || link).match(/[0-9a-f]{16}/)[0];

const all = async () => (await db.query('select id, game, status, version, state, winners, turn, summary, updated_at from jg_async_games order by created_at, updated_at')).rows;
const before = await all();
await db.exec('reset test.uid'); await db.exec(sql('stats/supabase/matches_convert.sql'));
const after = await all(), row = (g) => after.find((x) => x.id === g), kids = (g) => after.filter((x) => x.state.match?.id === row(g).state.match?.id && x.id !== g).sort((a, b) => a.state.match.n - b.state.match.n);

// the screenshot's challenge: two finished rounds (Ben won 1, Ann won 2), round 3 ready for Ann
let g = row(cr), h = kids(cr);
assert.deepEqual(h.map((x) => [x.status, x.winners, x.state.match.n, x.state.match.w, x.state.r[0].z, x.summary]), [['done', [B], 0, [0, 0], 'q1', 'Ben won round 1'], ['done', [A], 1, [0, 1], 'q2', 'Ann won round 2']]);
assert.equal(g.status, 'active'); assert.equal(g.version, 5); assert.equal(g.turn, A);
assert.deepEqual(g.state.match.n, 2); assert.deepEqual(g.state.match.w, [1, 1]); assert.deepEqual(g.state.r, []); assert.equal(g.state.st, 0); assert.equal(g.state.o.rounds, 1); assert.equal(g.state.o.diff, 'easy');
assert.ok(h.every((x) => x.updated_at < g.updated_at) && h[0].updated_at < h[1].updated_at, 'the finished rounds come before it');
// the page's rules play the next round from here: Ann starts round 3, Ben finishes it, it's over
let S = structuredClone(g.state); D.newRound(S, 'q3'); assert.equal(S.r[0].by, 0); S.r[0].t[0] = 9000; assert.deepEqual(D.afterFinish(S), { turn: 1, done: false });
S.r[0].t[1] = 8000; assert.deepEqual(D.afterFinish(S), { turn: null, done: true, winners: [1] });
const pl = (x) => ({ ...x, players: [{ id: A }, { id: B }] });
assert.deepEqual(M.tally(pl({ ...g, winners: [B], status: 'done', state: S })), { id: g.state.match.id, n: 3, w: [1, 2], t: 0, at: g.state.match.at });

// Bonus Round: Ben's head start gives him round 1; round 2 carries on half played, clocks and all
g = row(bo); h = kids(bo);
assert.deepEqual(h.map((x) => [x.winners, x.state.o.hs, x.state.o.hb]), [[[B], 30, 1]]);
assert.deepEqual(g.state.r, [{ z: 'p2', by: 1, s: [5, null], t: [33000, null] }]); assert.equal(g.state.st, 1); assert.deepEqual(g.state.match.w, [0, 1]); assert.equal(g.state.match.n, 1); assert.equal(g.turn, B);
S = structuredClone(g.state); S.r[0].t[1] = 60000; assert.deepEqual(D.afterFinish(S), { turn: null, done: true, winners: [1] }, 'Ben’s 60 s counts as 30 s');

// Two Truths: Ann won the first pair; her next one waits for Ben's guess as round 2
g = row(tt); h = kids(tt);
assert.deepEqual(h.map((x) => [x.winners, x.state.r.length, x.state.t, x.state.o.rounds, x.summary]), [[[A], 2, 'turns', 1, 'Ann won round 1']]);
assert.deepEqual(g.state.r, [{ by: 0, d: 'c', a: null, p: null }]); assert.equal(g.state.st, 0); assert.deepEqual(g.state.match.w, [1, 0]);
S = structuredClone(g.state); assert.deepEqual(T.next(S), { kind: 'guess', seat: 1 });
assert.deepEqual(T.guess(S, 1, 'x', [1, 2]), { turn: 1, done: false }); assert.deepEqual(T.next(S), { kind: 'give', seat: 1 });
T.give(S, 1, 'd'); assert.deepEqual(T.guess(S, 0, 'y', [0, 3]), { turn: null, done: true, winners: [0] }, 'one give and guess each, then the round is over');

// Daily Five and Word Shake: the challenge is round 1, nothing else changes
for (const x of [df, ws]) { const a = row(x), b = before.find((y) => y.id === x); assert.deepEqual({ ...a.state, match: undefined }, { ...b.state, match: undefined }); assert.equal(a.state.match.n, 0); assert.deepEqual(a.state.match.w, [0, 0]); assert.equal(a.version, b.version); assert.equal(kids(x).length, 0); }
// team games, other games, finished ones and matches stay as they were
for (const x of [team, wg, doneOld, already]) assert.deepEqual(row(x), before.find((y) => y.id === x), 'untouched');
// winners as duel.js would have them
for (const { g: x, want } of cases) { const [k] = kids(x); assert.deepEqual(k.winners, want === -1 ? [A, B] : [[A, B][want]], JSON.stringify(row(x).state.o) + JSON.stringify(k.state.r)); assert.deepEqual(row(x).state.match.w, want === -1 ? [0, 0] : want ? [0, 1] : [1, 0]); assert.equal(row(x).state.match.t, want === -1 ? 1 : 0); }
// the link: a match from its first round
const off = (await db.query('select state from jg_async_offers where token = $1', [token])).rows[0].state;
assert.equal(off.o.rounds, 1); assert.equal(off.o.len, 'short'); assert.equal(off.match.n, 0);
await as(B); const took = await one('select jg_async_offer_take($1)', [token]);
assert.equal((await db.query('select state from jg_async_games where id = $1', [took.id])).rows[0].state.match.id, off.match.id);
// ⚔️ records: the rounds played count (Cryptograms 1–1, Bonus Round Ben 1–0, Two Truths Ann 1–0)
const rec = async (u, game) => { await as(u); const r = (await one('select jg_rivals($1)', [game])).find((x) => x.id === (u === A ? B : A)); return r ? [r.w, r.l, r.t] : [0, 0, 0]; };
assert.deepEqual(await rec(A, 'cryptograms'), [1, 1, 0]); assert.deepEqual(await rec(B, 'bonus-round'), [1, 0, 0]); assert.deepEqual(await rec(A, 'two-truths'), [1, 0, 0]);
assert.equal(await one('select count(*)::int from paid'), 0, 'the finished rounds made here pay no Bricks');
// the page lists the match's rounds, newest row active
await as(A); const L = (await one('select jg_async_list($1)', ['cryptograms'])).filter((x) => x.state?.match);
assert.deepEqual(M.matchRows(L).map((x) => x.id), [cr]); assert.deepEqual(M.rounds(L, L.find((x) => x.id === cr)).map((x) => x.state.match.n), [0, 1, 2]);
assert.equal(M.matchNote(L.find((x) => x.id === cr), 0, A), 'Your turn · round 3 · 1–1 so far');

// Ann plays round 3 and the round ends the new way: smaller Bricks, the record goes on
S = structuredClone(row(cr).state); D.newRound(S, 'q3'); S.r[0].t[0] = 9000;
await one('select jg_async_move($1, 5, $2, $3, null, false, null, false)', [cr, S, B]);
await as(B); S.r[0].t[1] = 8000; await one('select jg_async_move($1, 6, $2, null, null, true, $3, false)', [cr, S, [B]]);
assert.deepEqual(await rec(A, 'cryptograms'), [1, 2, 0]); assert.equal(await one(`select count(*)::int from paid where kind = 'game' and n = 2`), 2);
// a page still holding the old challenge can't write over it
await as(A); await assert.rejects(db.query('select jg_async_move($1, 4, $2, $3, null, false, null, false)', [bo, { v: 1, o: { rounds: 3 }, r: [] }, A]), /stale/);

// safe to run again: nothing changes
const again = await all(); await db.exec('reset test.uid'); await db.exec(sql('stats/supabase/matches_convert.sql'));
assert.deepEqual(await all(), again);
console.log('ok: matches convert');
