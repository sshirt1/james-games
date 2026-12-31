// Tests brain-wager/supabase/brain_wager_group.sql (👥 group challenges: invites that last) in PGlite, with small
// stand-ins for the James Games accounts, friends, groups and guests. Run it from a folder that has PGlite:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/brain-wager/test/group.test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../', import.meta.url).pathname;
const E = await import(root + 'engine.js');
const { ADULT } = await import(root + 'questions.js');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const call = async (sql, params) => (await q(sql, params))[0];
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table auth.users (id uuid primary key, is_anonymous boolean default false, created_at timestamptz default now());
create table pinochle_players (id uuid primary key references auth.users (id) on delete cascade, name text, avatar jsonb, hidden boolean default false);
create function jg_can_see(p uuid) returns boolean language sql as $$ select true $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$;
create table jg_friends (a uuid, b uuid, status text);
create function jg_is_friend(x uuid, y uuid) returns boolean language sql stable as $$
  select exists (select 1 from jg_friends where status = 'friends' and ((a = x and b = y) or (a = y and b = x))) $$;
create table jg_invites (id uuid primary key default gen_random_uuid(), from_id uuid, to_id uuid, game text, label text, code text, created_at timestamptz default now(), dismissed boolean default false);
create table jg_group_members (group_id uuid, player_id uuid, status text);
create function jg_in_group(g uuid, p uuid) returns boolean language sql stable as $$ select exists (select 1 from jg_group_members where group_id = g and player_id = p and status = 'member') $$;
create table jg_async_games (players uuid[]);
create table jg_async_offers (from_id uuid, taken_by uuid, expires_at timestamptz, created_at timestamptz default now());
create table jg_player_days (player_id uuid);
`);
await db.exec(fs.readFileSync(root + 'supabase/brain_wager.sql', 'utf8'));
for (let i = 0; i < 2; i++) await db.exec(fs.readFileSync(root + 'supabase/brain_wager_group.sql', 'utf8'));   // safe to run again
console.log('sql loaded');

const id = (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-0000-0000-0000-00000000000${n}`;
const H = id(1), A = id(2), B = id(3), C = id(4), G = id(5), GR = '99999999-9999-9999-9999-999999999999';
await q(`insert into auth.users (id, is_anonymous, created_at) values ($1,false,now()),($2,false,now()),($3,false,now()),($4,false,now()),($5,true,now() - interval '9 days')`, [H, A, B, C, G]);
await q(`insert into pinochle_players (id, name) values ($1,'Host'),($2,'Ann'),($3,'Ben'),($4,'Cat'),($5,'Gus')`, [H, A, B, C, G]);
await q(`insert into jg_friends values ($1,$2,'friends'),($1,$3,'asked')`, [H, A, B]);
await q(`insert into jg_group_members values ($1,$2,'member'),($1,$3,'member'),($1,$4,'member'),($1,$5,'member')`, [GR, H, A, B, C]);
const as = (u) => db.exec(`set test.uid = '${u}'`);
const mine = async () => (await call(`select brain_wager_mine() as r`)).r;

await as(H);
const qs = [E.pickQuestions(ADULT, 10, { seed: 3 }).map((x) => ({ id: x.id, cat: x.cat, q: x.q, a: x.a }))];
const made = (await call(`select brain_wager_create($1::jsonb) as r`, [JSON.stringify({ name: 'Work Trivia', kind: 'quiz', n: 10, secs: 30, rounds: 1, openHours: 168, questions: qs })])).r;

// friends: only real friends get invited
let r = (await call(`select brain_wager_invite($1, null, $2::uuid[]) as r`, [made.code, [A, B]])).r;
assert.equal(r.invited, 1); assert.equal(r.ids.length, 1);
await assert.rejects(call(`select brain_wager_invite($1, null, $2::uuid[]) as r`, [made.code, [B]]), /Pick someone/);
// a group: everyone but me; Ann was just invited (skipped), Ben and Cat get one
r = (await call(`select brain_wager_invite($1, $2) as r`, [made.code, GR])).r;
assert.equal(r.invited, 2); assert.equal(r.skipped, 1);
const inv = await q(`select to_id, label, game, code from jg_invites order by created_at`);
assert.equal(inv.length, 3); assert.ok(inv.every((x) => x.game === 'brain-wager' && x.code === made.code && /quiz “Work Trivia”/.test(x.label)));

// invited people see it on their lists, with who invited them, until they join
await as(B);
let m = await mine();
assert.equal(m.length, 1); assert.equal(m[0].invited, true); assert.equal(m[0].from, 'Host'); assert.equal(m[0].round.status, 'open');
assert.equal((await call(`select brain_wager_peek($1) as r`, [made.code])).r.invitedBy, 'Host');
await call(`select brain_wager_join($1)`, [made.code]);
m = await mine();
assert.equal(m.length, 1); assert.ok(!m[0].invited);
assert.equal((await q(`select * from brain_wager_invites where player_id = $1`, [B])).length, 0);
// Ben is in now, so he can invite the group too; everyone else is already in or invited a moment ago
r = (await call(`select brain_wager_invite($1, $2) as r`, [made.code, GR])).r;
assert.equal(r.invited, 0); assert.equal(r.already, 1);
// no thanks
await as(C);
assert.equal((await mine()).length, 1);
await call(`select brain_wager_invite_dismiss($1)`, [made.code]);
assert.equal((await mine()).length, 0);
// not in it: can't invite; not in the group: can't invite it
await assert.rejects(call(`select brain_wager_invite($1, $2) as r`, [made.code, GR]), /Join it first/);
await as(A);
await call(`select brain_wager_join($1)`, [made.code]);
await assert.rejects(call(`select brain_wager_invite($1, $2) as r`, [made.code, '88888888-8888-8888-8888-888888888888']), /aren’t in that group/);

// 👤 a guest in a running quiz stays, even after 7 days; once it's over, they're tidied away like before
await as(G);
await call(`select brain_wager_join($1)`, [made.code]);
assert.equal((await call(`select jg_guest_tidy() as n`)).n, 0);
await q(`update brain_wager_events set ends_at = now() - interval '1 hour'`);
assert.equal((await call(`select jg_guest_tidy() as n`)).n, 1);
// an ended quiz's invites don't show
await as(H);
r = await assert.rejects(call(`select brain_wager_invite($1, $2) as r`, [made.code, GR]), /over/);
console.log('group challenges: ok');
