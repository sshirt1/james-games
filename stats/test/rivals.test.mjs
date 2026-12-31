// Tests stats/supabase/rivals.sql (⚔️ head-to-head records in challenges) in PGlite, and the words in pinochle/js/rivals.js.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/rivals.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, db = new PGlite();
const [A, B, C] = 'abc'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0], as = (id) => db.exec(`set test.uid = '${id}'`);
await db.exec(`create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table jg_async_games (id uuid primary key default gen_random_uuid(), game text, players uuid[], status text, winners uuid[], updated_at timestamptz, state jsonb not null default '{}');`);
await db.exec(fs.readFileSync(root + 'stats/supabase/rivals.sql', 'utf8')); await db.exec(fs.readFileSync(root + 'stats/supabase/rivals.sql', 'utf8'));   // safe to run again
let t = 0; const end = (game, players, winners, status = 'done') => db.query('insert into jg_async_games (game, players, status, winners, updated_at) values ($1, $2, $3, $4, $5)', [game, players, status, winners, new Date(1.8e12 + ++t * 60000)]);
// Ann and Ben in Bonus Round: Ann, Ann, a tie, then Ben 3 in a row (the newest last)
await end('bonus-round', [A, B], [A]); await end('bonus-round', [B, A], [A]); await end('bonus-round', [A, B], [A, B]);
await end('bonus-round', [A, B], [B]); await end('bonus-round', [B, A], [B]); await end('bonus-round', [A, B], [B]);
await end('bonus-round', [A, B], null, 'active');          // not finished: doesn't count
await end('word-garden', [A, B], [A]);                     // a two-player Word Garden game counts too (every two-player game does)
await end('cryptograms', [A, B], [A]); await end('cryptograms', [A, B, C], [A]);   // three players: not a challenge
await end('draw-guess', [A, B], null); await end('draw-guess', [A, B], [B]);   // Draw & Guess's take turns is a team game: never in the records
await end('bonus-round', [B, C], [C]);                     // Ann isn't in it
const rows = async (g = null) => Object.fromEntries((await one('select jg_rivals($1)', [g])).map((r) => [`${r.game}:${r.id.slice(-1)}`, { w: r.w, l: r.l, t: r.t, s: r.s, n: r.n }]));
await as(A);
assert.deepEqual(await rows('bonus-round'), { 'bonus-round:b': { w: 2, l: 3, t: 1, s: 'l', n: 3 } });
assert.deepEqual(await rows(), { 'bonus-round:b': { w: 2, l: 3, t: 1, s: 'l', n: 3 }, 'word-garden:b': { w: 1, l: 0, t: 0, s: 'w', n: 1 }, 'cryptograms:b': { w: 1, l: 0, t: 0, s: 'w', n: 1 }, '*:b': { w: 4, l: 3, t: 1, s: 'w', n: 2 } });
await as(B); assert.deepEqual(await rows('bonus-round'), { 'bonus-round:a': { w: 3, l: 2, t: 1, s: 'w', n: 3 }, 'bonus-round:c': { w: 0, l: 1, t: 0, s: 'l', n: 1 } });
await as(C); assert.deepEqual(await rows('cryptograms'), {});
await as(''); assert.deepEqual(await one('select jg_rivals()'), []);
assert.equal(await one(`select has_function_privilege('anon', 'jg_rivals(text)', 'execute')`), false);
assert.equal(await one(`select has_function_privilege('authenticated', 'jg_rivals(text)', 'execute')`), true);

// the words (rivals.js needs no browser for these)
const src = fs.readFileSync(root + 'pinochle/js/rivals.js', 'utf8').replace(/^import .*$/gm, '').replace(/supabaseClient|\bsb\b/g, 'null');
const R = await import(`data:text/javascript,${encodeURIComponent(src)}`);
assert.deepEqual(R.rivalText(null, 'Shai'), { rec: 'Your first challenge with Shai', streak: '' });
assert.deepEqual(R.rivalText({ w: 2, l: 3, t: 1, s: 'l', n: 3 }, 'Shai'), { rec: 'Shai leads 3–2, 1 tie', streak: '🔥 Shai has won the last 3' });
assert.deepEqual(R.rivalText({ w: 5, l: 3, t: 0, s: 'w', n: 1 }, 'Shai'), { rec: 'You lead Shai 5–3', streak: 'You won the last one' });
assert.deepEqual(R.rivalText({ w: 2, l: 2, t: 2, s: 't', n: 2 }, 'Shai'), { rec: 'You and Shai are even at 2–2, 2 ties', streak: 'The last 2 were ties' });
assert.equal(R.rivalShort(null, 'Shai'), ''); assert.equal(R.rivalShort({ w: 4, l: 1, t: 0, s: 'w', n: 4 }, 'Shai'), 'You lead 4–1 · 🔥 you’ve won 4 in a row');
assert.deepEqual(R.rivalText({ game: 'secret-agents', w: 3, l: 1, t: 0, s: 'w', n: 2 }, 'Shai'), { rec: 'You and Shai won 3 of 4 together', streak: '🔥 2 wins in a row' });
assert.equal(R.rivalShort({ game: 'secret-agents', w: 3, l: 1, t: 0, s: 'l', n: 1 }, 'Shai'), 'Won 3 of 4 together');
assert.ok(R.rivalHTML(null, '<b>').includes('&#60;b&#62;'));   // names are escaped
const now = Date.now(), g = (status, ago) => ({ status, updatedAt: new Date(now - ago).toISOString() });
assert.equal(R.recent([g('done', 1000), g('active', 1000), g('done', 2 * R.DAY)]).length, 1);   // finished ones stay a day
console.log('ok: rivals');
// a challenge's row: the record once it has loaded, and a clear line before the first finished one
const rv = { ready: true, get: (id) => (id === 'b' ? { w: 1, l: 0, t: 0, s: 'w', n: 1 } : null) };
assert.equal(R.rowRecord(rv, { id: 'b', name: 'MommyB' }), '⚔️ You lead 1–0'); assert.equal(R.rowRecord(rv, { id: 'c', name: 'Amy' }), '⚔️ Your first challenge together');
assert.equal(R.rowRecord({ ready: false }, { id: 'b', name: 'MommyB' }), '');
assert.equal(R.veteran([], { map: new Map() }), false); assert.equal(R.veteran([], { map: new Map([['b', {}]]) }), true); assert.equal(R.veteran([{}], null), true);
console.log('ok: rows');
