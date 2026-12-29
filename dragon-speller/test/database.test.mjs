// Tests supabase/spelling_packs.sql in PGlite.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/dragon-speller/test/database.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const sql = fs.readFileSync(new URL('../supabase/spelling_packs.sql', import.meta.url), 'utf8'), db = new PGlite(), [A, B] = 'ab'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
await db.exec(`create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text); insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');`); await db.exec(sql); await db.exec(sql);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
const save = (c, n, l) => one('select dragon_pack_save($1, $2, $3)', [c, n, JSON.stringify(l)]), open = (c) => one('select dragon_pack_open($1)', [c]), stop = (c) => one('select dragon_pack_stop($1)', [c]);
const L = [['l14', '14', ['running', "don't"]], ['l1500', '15', ['loose', 'a']]]; L[0][0] = 'l1400';
await as(''); await assert.rejects(save(null, 'x', L), /signed in/); await as(A); const c = await save(null, ' 5th grade ', L); assert.match(c, /^[0-9a-f]{10}$/);
for (const bad of [[], {}, [['x', '14', ['cat']]], [['l1400', '14', []]], [['l1400', '14', ['<b>']]], [['l1400', '14', [3]]], [['l1400', '', ['cat']]], [['l1400', 'x'.repeat(31), ['cat']]], [['l1400', null, ['cat']]], [['l1400', '14', Array(41).fill('cat')]], Array(41).fill(L[0])]) await assert.rejects(save(null, 'x', bad), undefined, JSON.stringify(bad).slice(0, 60));
await assert.rejects(save(null, '  ', L), /name/); await as(''); assert.deepEqual(await open(c), { n: '5th grade', l: L }); assert.equal(await open('nope'), null);
await as(B); await assert.rejects(save(c, 'mine', L), /link gone/); await stop(c); assert.ok(await open(c)); await as(A); assert.equal(await save(c, 'New', [L[1], L[0]]), c); assert.equal((await open(c)).l[0][1], '15'); assert.equal((await open(c)).n, 'New');
await stop(c); assert.equal(await open(c), null); await assert.rejects(save(c, 'x', L), /link gone/); for (let i = 0; i < 10; i++) await save(null, 'x', L); await assert.rejects(save(null, 'x', L), /10 links/);
for (const [r, f, ok] of [['anon', 'dragon_pack_open(text)', true], ['anon', 'dragon_pack_save(text,text,jsonb)', false], ['anon', 'dragon_pack_stop(text)', false], ['authenticated', 'dragon_pack_save(text,text,jsonb)', true]]) assert.equal(await one(`select has_function_privilege('${r}', '${f}', 'execute')`), ok, f);
assert.equal(await one(`select has_table_privilege('anon', 'dragon_speller_packs', 'select')`), false); console.log('ok: spelling packs');
