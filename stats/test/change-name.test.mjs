// Tests stats/supabase/change_name.sql in PGlite (Postgres in WebAssembly), with small stand-ins for the accounts.
// Run it from any folder that has PGlite installed:
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/change-name.test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname;
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;
await db.waitReady;   // before pretending to be a browser, or PGlite thinks it's in one
globalThis.window = {}; globalThis.location = { search: '' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { emailFor } = await import(root + 'pinochle/js/account.js');
await db.exec(`
create role anon; create role authenticated;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb, updated_at timestamptz);
create table auth.identities (user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);
create table pinochle_players (id uuid primary key, name text not null, avatar jsonb);
create unique index on pinochle_players (lower(name));
create table yaniv_game_players (game_id text, player_id uuid, name text not null);
create table jg_paused_games (id int, players uuid[], names jsonb);`);
const sql = fs.readFileSync(root + 'stats/supabase/change_name.sql', 'utf8');
await db.exec(sql); await db.exec(sql);   // safe to run again

// the database and the website work out the same sign-in address
for (const n of ['James', 'Grandma Sue', 'a', 'Al', 'a-b', 'A_b', 'Mr. T', '-Zed-', 'Zoë', 'Ñandú 7', 'O’Neil', '🐶 dog', 'X  Y', '李雷'])
  assert.equal((await q('select jg_name_email($1) e', [n]))[0].e, emailFor(n), n);

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
for (const [id, name, mail] of [[A, 'James', emailFor('James')], [B, 'a b', emailFor('a b')], [C, 'Parent', 'parent@example.com']]) {
  await q('insert into auth.users values ($1,$2,$3)', [id, mail, { email: mail }]);
  await q(`insert into auth.identities values ($1,'email',$2)`, [id, { sub: id, email: mail }]);
  await q('insert into pinochle_players values ($1,$2)', [id, name]);
}
await q(`insert into yaniv_game_players values ('g',$1,'James'),('g',$2,'a b'),('g',null,'James')`, [A, B]);
await q(`insert into jg_paused_games values (1,$1,'["James","a b"]'),(2,$2,'["James","a b"]')`, [[A, B], [B]]);
const as = (u) => db.exec(`set test.uid = '${u}'`);
const change = async (n, mail = emailFor(n)) => (await q('select jg_change_name($1,$2) r', [n, mail]))[0].r;

await as(''); await assert.rejects(change('Zed'), /Not signed in/);
await as(A);
await assert.rejects(change('A B'), /taken/);
await assert.rejects(change('a-b'), /taken/);          // a different name with the same sign-in address
await assert.rejects(change('x'), /2–20/);
await assert.rejects(change('Zed', 'someone@else.com'), /won’t work/);
await assert.rejects(change('李'.repeat(20)), /won’t work/);   // sign-in address too long
assert.equal((await q('select name from pinochle_players where id=$1', [A]))[0].name, 'James');
assert.equal((await change('  Captain   Jamesy Boy ')).name, 'Captain Jamesy Boy');
const u = (await q('select u.email, raw_user_meta_data m, identity_data d from auth.users u join auth.identities i on i.user_id=u.id where u.id=$1', [A]))[0];
assert.deepEqual([u.email, u.m.email, u.d.email, u.d.sub], [...Array(3).fill(emailFor('Captain Jamesy Boy')), A]);
assert.deepEqual((await q('select name from yaniv_game_players')).map((r) => r.name).sort(), ['Captain Jamesy B', 'James', 'a b']);
assert.deepEqual((await q('select names from jg_paused_games order by id')).map((r) => r.names), [['Captain Jamesy B', 'a b'], ['James', 'a b']]);
assert.equal((await change('captain jamesy boy')).name, 'captain jamesy boy');   // just the capitals
await as(B); assert.equal((await change('James')).name, 'James');   // the old name is free again
await as(C); await assert.rejects(change('Zed'), /can’t change/);   // another app's account
console.log('all good');
