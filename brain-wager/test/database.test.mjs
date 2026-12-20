// Tests brain-wager/supabase/brain_wager.sql in PGlite (Postgres in WebAssembly), with small stand-ins for the
// James Games accounts. Run it from any folder that has PGlite installed:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/brain-wager/test/database.test.mjs
// It also checks that the database marks answers right or wrong exactly like engine.js, for every answer in the library.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname;
const E = await import(root + 'engine.js');
const { ADULT, KIDS } = await import(root + 'questions.js');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, avatar jsonb, hidden boolean default false);
create function jg_can_see(p uuid) returns boolean language sql as $$ select true $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$;
`);
await db.exec(fs.readFileSync(root + 'supabase/brain_wager.sql', 'utf8'));
await db.exec(fs.readFileSync(root + 'supabase/brain_wager.sql', 'utf8'));   // safe to run again
console.log('sql loaded twice');

// ---- matching: SQL == JS
const cases = [];
const mut = (s, k) => { if (s.length < 3) return s; const i = (k * 7) % s.length; return s.slice(0, i) + s.slice(i + 1); };
let k = 0;
for (const [, , , , a] of [...ADULT, ...KIDS]) {
  for (const x of a) { cases.push([x, a]); cases.push([mut(x, k++), a]); cases.push([x + 's', a]); cases.push([x.toUpperCase() + '!', a]); }
}
cases.push(['twenty four', ['24']], ['One hundred and twelve', ['112']], ['Ångström', ['angstrom']], ['the the', ['the']], ['a', ['a']], ['', ['x']], ['Mjölnir', ['Mjolnir']]);
const res = await q(`select brain_wager_match(x ->> 0, x -> 1) as m, brain_wager_norm(x ->> 0) as n from jsonb_array_elements($1::jsonb) x`, [JSON.stringify(cases)]);
let bad = 0;
res.forEach((r, i) => {
  const js = E.isRight(cases[i][0], cases[i][1]), jn = E.norm(cases[i][0]);
  if (js !== r.m || jn !== r.n) { if (bad++ < 10) console.log('DIFF', JSON.stringify(cases[i]), js, r.m, jn, r.n); }
});
console.log('match cases', cases.length, 'differences', bad);
assert.equal(bad, 0);

// ---- a tournament
const H = '11111111-1111-1111-1111-111111111111', P = '22222222-2222-2222-2222-222222222222', R = '33333333-3333-3333-3333-333333333333';
await q(`insert into pinochle_players (id, name) values ($1,'Host'),($2,'Pat'),($3,'Rae')`, [H, P, R]);
const as = (u) => db.exec(`set test.uid = '${u}'`);
const call = async (sql, params) => (await q(sql, params))[0];
const rounds = [E.pickQuestions(ADULT, 10, { seed: 1 }), E.pickQuestions(ADULT, 10, { seed: 2 })].map((r) => r.map((x) => ({ id: x.id, cat: x.cat, q: x.q, a: x.a })));
await as(H);
const made = (await call(`select brain_wager_create($1::jsonb) as r`, [JSON.stringify({ name: 'Office Cup', kind: 'tournament', n: 10, secs: 30, rounds: 2, everyHours: 24, openHours: 24, champ: 'total', questions: rounds })])).r;
assert.match(made.code, /^[A-Z0-9]{6}$/);
await as(P); assert.equal((await call(`select brain_wager_peek($1) as r`, [made.code.toLowerCase()])).r.joined, false);
await call(`select brain_wager_join($1)`, [made.code]);
await as(R); await call(`select brain_wager_join($1)`, [made.code]);
let ev = (await call(`select brain_wager_event($1) as r`, [made.code])).r;
assert.equal(ev.players.length, 3); assert.equal(ev.roundList[0].status, 'open'); assert.equal(ev.roundList[1].status, 'soon');
const r1 = ev.roundList[0].id;
// Pat plays round 1: right answers with high numbers on the first 5, then a wrong one
await as(P);
for (let i = 0; i < 10; i++) {
  const s = (await call(`select brain_wager_serve($1) as r`, [r1])).r;
  assert.equal(s.idx, i); assert.ok(s.q && !s.a && !s.right);
  const again = (await call(`select brain_wager_serve($1) as r`, [r1])).r;   // same question while it's open
  assert.equal(again.idx, i);
  const right = i < 5 ? rounds[0][i].a[0] : 'zzz';
  const rv = (await call(`select brain_wager_answer($1,$2,$3,$4) as r`, [r1, i, right, 10 - i])).r;
  assert.equal(rv.answers[0].ok, i < 5); assert.equal(rv.answers[0].pts, i < 5 ? 10 - i : 0);
}
assert.equal((await call(`select brain_wager_serve($1) as r`, [r1])).r.done, true);
await assert.rejects(call(`select brain_wager_answer($1,$2,$3,$4) as r`, [r1, 99, 'x', 1]));
await call(`select brain_wager_challenge($1, 5)`, [r1]);
await assert.rejects(call(`select brain_wager_challenge($1, 0)`, [r1]), /can’t be checked/);   // it was right
// Rae: a used number falls back to the smallest left; an expired question becomes 0
await as(R);
let s = (await call(`select brain_wager_serve($1) as r`, [r1])).r;
await call(`select brain_wager_answer($1,0,$2,3)`, [r1, rounds[0][0].a[0]]);
s = (await call(`select brain_wager_serve($1) as r`, [r1])).r;
let rv = (await call(`select brain_wager_answer($1,1,$2,3) as r`, [r1, rounds[0][1].a[0]])).r;
assert.equal(rv.answers.find((a) => a.id === R).conf, 1);
s = (await call(`select brain_wager_serve($1) as r`, [r1])).r;
await q(`update brain_wager_answers set served_at = now() - interval '1 minute' where round_id = $1 and player_id = $2 and idx = 2`, [r1, R]);
s = (await call(`select brain_wager_serve($1) as r`, [r1])).r;
assert.equal(s.idx, 3); assert.deepEqual(s.used.sort(), [1, 2, 3]);   // timed out on question 3: used 2
assert.equal(rv.answers.length, 2);   // Pat and Rae answered question 2
// the host can't check answers before finishing the round
await as(H);
ev = (await call(`select brain_wager_event($1) as r`, [made.code])).r;
assert.equal(ev.checks.length, 0); assert.equal(ev.waitingChecks, 1);
await assert.rejects(call(`select brain_wager_judge($1,$2,5,true)`, [r1, P]), /Finish this round/);
for (let i = 0; i < 10; i++) { await call(`select brain_wager_serve($1)`, [r1]); await call(`select brain_wager_answer($1,$2,$3,$4)`, [r1, i, 'zzz', i + 1]); }
ev = (await call(`select brain_wager_event($1) as r`, [made.code])).r;
assert.equal(ev.checks.length, 1);
await call(`select brain_wager_judge($1,$2,5,true)`, [r1, P]);
ev = (await call(`select brain_wager_event($1) as r`, [made.code])).r;
assert.equal(ev.scores[P][0], 10 + 9 + 8 + 7 + 6 + 5);
assert.equal(ev.scores[H][0], 6);   // the host's 'zzz' on question 6 (worth 6) counts too
// close round 1, open and close round 2, everything settles
await q(`update brain_wager_rounds set opens_at = now() - interval '2 days', closes_at = now() - interval '1 day' where no = 1`);
await q(`update brain_wager_rounds set opens_at = now() - interval '1 day', closes_at = now() - interval '1 second' where no = 2`);
await q(`update brain_wager_events set ends_at = now() - interval '1 second'`);
await as(P);
assert.equal((await call(`select brain_wager_serve($1) as r`, [r1])).r.closed, true);
await as(R);
const rv2 = (await call(`select brain_wager_review($1) as r`, [r1])).r;
assert.equal(rv2.length, 10);
await db.exec(`set test.uid = ''`);
const due = (await call(`select brain_wager_due() as r`)).r;
ev = (await (async () => { await as(H); return call(`select brain_wager_event($1) as r`, [made.code]); })()).r;
assert.equal(ev.settled, true); assert.deepEqual(ev.champions, [P]);
const gp = await q(`select * from brain_wager_game_players order by game_id, seat`);
assert.equal(gp.length, 3); assert.equal(gp[0].player_id, P); assert.equal(gp[0].place, 1);
const st = (await call(`select brain_wager_stats($1) as r`, [P])).r;
assert.equal(st.summary.titles, 1); assert.equal(st.summary.correct, 6); assert.equal(st.summary.wins, 1);
const lb = (await call(`select brain_wager_leaderboard() as r`)).r;
assert.equal(lb[0].id, P);
const mine = (await call(`select brain_wager_mine() as r`)).r;
assert.equal(mine.length, 1); assert.equal(mine[0].settled, true);
// a live game report and the seen list
await as(H);
await call(`select brain_wager_report_game($1::jsonb)`, [JSON.stringify({ id: 'live-abcdefgh', rounds: 1, n: 10, secs: 30, startedAt: Date.now(), qids: ['a0001', 'a0002'],
  players: [{ userId: H, name: 'Host', score: 20, place: 1, correct: 4, asked: 10 }, { userId: null, name: 'Guest', score: 3, place: 2, correct: 1, asked: 10 }] })]);
const seen = (await call(`select brain_wager_seen_ids($1::uuid[]) as r`, [[H, P]])).r;
assert.ok(seen.a0001 && Object.keys(seen).length > 10);
// a quiz on its own: one round, delete
const quiz = (await call(`select brain_wager_create($1::jsonb) as r`, [JSON.stringify({ name: 'Family night', kind: 'quiz', level: 'kids', n: 10, secs: 45, openHours: 168, questions: [rounds[0]] })])).r;
await call(`select brain_wager_delete($1)`, [quiz.id]);
assert.equal((await call(`select brain_wager_event($1) as r`, [quiz.code])).r, null);
console.log('database tests ok', JSON.stringify(due));
// notifications: a round that just opened (not the first round of a brand-new quiz), and one closing soon
await as(H);
const t2 = (await call(`select brain_wager_create($1::jsonb) as r`, [JSON.stringify({ name: 'Weekly', kind: 'tournament', n: 10, secs: 30, rounds: 2, everyHours: 72, openHours: 48, questions: rounds })])).r;
await as(P); await call(`select brain_wager_join($1)`, [t2.code]);
await db.exec(`set test.uid = ''`);
assert.deepEqual((await call(`select brain_wager_due() as r`)).r, []);
await q(`update brain_wager_rounds set opens_at = now() - interval '1 hour', closes_at = now() + interval '2 hours' where event_id = $1 and no = 2`, [t2.id]);
await q(`update brain_wager_rounds set opens_at = now() - interval '40 hours', closes_at = now() + interval '3 hours' where event_id = $1 and no = 1`, [t2.id]);
const d2 = (await call(`select brain_wager_due() as r`)).r;
assert.deepEqual(d2.map((x) => [x.kind, x.no]), [['open', 2], ['soon', 1]]);
console.log('due', JSON.stringify(d2.map((x) => [x.kind, x.no, x.to.length])));
assert.deepEqual((await call(`select brain_wager_due() as r`)).r, []);   // each once
