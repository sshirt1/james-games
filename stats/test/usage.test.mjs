// Tests stats/supabase/usage.sql (📈 Usage counts, 👤 Players, the 90-day tidy-up) in PGlite.
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/usage.test.mjs
// ROWS=<file> also checks it with real counts: [[seconds, device, kind, game, signed_in, gid, tz], …]
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';
const { PGlite } = await import(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite'));
const root = new URL('../../', import.meta.url).pathname, SQL = fs.readFileSync(root + 'stats/supabase/usage.sql', 'utf8');
const [J, B, C] = 'abc'.split('').map((x) => `00000000-0000-0000-0000-00000000000${x}`);
async function fresh() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema cron;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
    create table cron.jobs (name text primary key, s text, c text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.jobs values (a, b, c) on conflict (name) do update set s = b; select 1::bigint $$;
    create table pinochle_players (id uuid primary key, name text, created_at timestamptz default now());
    insert into pinochle_players values ('${J}', 'James'), ('${B}', 'Bo'), ('${C}', 'Cy');`);
  return db;
}
const one = async (db, q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const as = (db, id) => db.exec(`set test.uid = '${id}'`);
const TZ = 'America/Chicago', sum = (db, g = null) => one(db, 'select jg_usage_summary($1, $2)', [TZ, g]);

const db = await fresh();
await db.exec(SQL); await db.exec(SQL);   // safe to run again
await db.exec(`insert into jg_owners (player_id) values ('${J}') on conflict do nothing`);
assert.equal(await one(db, 'select count(*)::int from cron.jobs'), 1);

// ---- players: two devices are one person, guests stay guests, old pages (no p_player) still count
const log = (dev, kind, game, signed, gid, player) => db.query('select jg_log($1,$2,$3,$4,$5,$6,$7)', [dev, kind, game, signed, gid, TZ, player]);
await as(db, '');
await log('phonephone1', 'open', 'comet-keys', true, null, J);
await log('phonephone1', 'start', 'comet-keys', true, 'g1', J); await log('phonephone1', 'start', 'comet-keys', true, 'g1', J);   // the same game twice
await log('laptoplap22', 'start', 'comet-keys', true, 'g2', J); await log('laptoplap22', 'start', 'yaniv', true, 'g3', J);
await log('boboboboob3', 'join', 'yaniv', true, 'g3', B);
await log('guestguest4', 'start', 'yaniv', false, 'g4', null);
await log('stranger555', 'start', 'yaniv', true, 'g5', '00000000-0000-0000-0000-0000000000ff');   // no such account
await db.query('select jg_log(p_device => $1, p_kind => $2, p_game => $3, p_signed => true, p_gid => $4, p_tz => $5)', ['oldpageold6', 'start', 'bingo', 'g6', TZ]);
await assert.rejects(one(db, 'select jg_usage_players()'), /not_owner/); await assert.rejects(one(db, 'select jg_usage_player($1)', [B]), /not_owner/);
await as(db, B); await assert.rejects(one(db, 'select jg_usage_players()'), /not_owner/);
await as(db, J); let p = (await one(db, 'select jg_usage_players()')).periods;
for (const k of ['today', 'week', 'month', 'all']) {
  assert.deepEqual(p[k].players.map((x) => [x.name, x.n, x.days, x.top]), [['James', 3, 1, 'comet-keys'], ['Bo', 1, 1, 'yaniv']]);
  assert.deepEqual(p[k].guests, { n: 1, devices: 1, top: 'yaniv' });
}
p = (await one(db, 'select jg_usage_players($1)', [['yaniv']])).periods.all;
assert.deepEqual(p.players.map((x) => [x.name, x.n]), [['Bo', 1], ['James', 1]]);
const det = await one(db, 'select jg_usage_player($1)', [J]);
assert.deepEqual(det.days.map((d) => [d.n, d.games]), [[3, [['comet-keys', 2], ['yaniv', 1]]]]);
assert.equal((await one(db, `select jg_usage_summary('${TZ}')`)).periods.all.rows.find((r) => r.game === 'comet-keys').people, 2);
// nobody but the functions can read the tables
for (const t of ['jg_player_days', 'jg_usage_days', 'jg_usage_devices', 'jg_usage_day_games', 'jg_usage_hours']) for (const r of ['anon', 'authenticated']) {
  assert.equal(await one(db, `select has_table_privilege('${r}', '${t}', 'select, insert, update, delete, truncate')`), false, t);
}
assert.equal(await one(db, `select has_function_privilege('anon', 'jg_usage_players(text[])', 'execute')`), false);
assert.equal(await one(db, `select has_function_privilege('authenticated', 'jg_usage_tidy(int)', 'execute')`), false);
await db.exec(`delete from pinochle_players where id = '${B}'`);
assert.equal(await one(db, `select count(*)::int from jg_player_days where player_id = '${B}'`), 0);

// ---- the tidy-up: every all-time number must be the same after it
const strip = (s) => { const x = structuredClone(s); delete x.games; return x; };   // 'games' is only for old copies of the page
async function tidy(rows, label) {
  const d = await fresh(); await d.exec(SQL); await d.exec(`insert into jg_owners (player_id) values ('${J}')`); await as(d, J);
  const put = JSON.stringify(rows);
  await d.query(`insert into jg_usage (at, device, kind, game, signed_in, gid, tz) select to_timestamp((r->>0)::numeric), 'dev' || lpad(r->>1, 8, '0'), r->>2, r->>3, (r->>4)::boolean, r->>5, r->>6 from jsonb_array_elements($1::jsonb) r`, [put]);
  if (process.env.OLD) {   // the version before this change gives the same answers
    const o = await fresh(); await o.exec(execSync(`git -C ${root} show ${process.env.OLD}:stats/supabase/usage.sql`).toString()); await o.exec(`insert into jg_owners (player_id) values ('${J}')`); await as(o, J);
    await o.query(`insert into jg_usage (at, device, kind, game, signed_in, gid, tz) select to_timestamp((r->>0)::numeric), 'dev' || lpad(r->>1, 8, '0'), r->>2, r->>3, (r->>4)::boolean, r->>5, r->>6 from jsonb_array_elements($1::jsonb) r`, [put]);
    for (const g of [null, ['yaniv', 'word-shake', 'dogdoku']]) assert.deepEqual(strip(await sum(d, g)), strip(await sum(o, g)), `${label}: same as before`);
  }
  const filters = [null, ['yaniv', 'word-shake', 'dogdoku']], before = []; for (const g of filters) before.push(strip(await sum(d, g)));
  const n0 = await one(d, 'select count(*)::int from jg_usage'), gone = await one(d, 'select jg_usage_tidy(90)');
  assert.ok(gone > 0); assert.equal(await one(d, 'select count(*)::int from jg_usage'), n0 - gone);
  assert.equal(await one(d, `select count(*)::int from jg_usage where at < now() - interval '91 days'`), 0);
  for (const [i, g] of filters.entries()) {
    const a = strip(await sum(d, g)), b = before[i];
    a.since = String(a.since).slice(0, 10); b.since = String(b.since).slice(0, 10);
    assert.deepEqual(a, b, `${label}: tidying changed a number`);
  }
  assert.equal(await one(d, 'select jg_usage_tidy(90)'), 0);
  console.log(`${label}: ${n0} rows, ${gone} squeezed into ${await one(d, 'select (select count(*) from jg_usage_days) + (select count(*) from jg_usage_day_games) + (select count(*) from jg_usage_hours) + (select count(*) from jg_usage_devices)')}`);
  return d;
}
const now = Date.now() / 1000, day = 86400, GAMES = ['yaniv', 'word-shake', 'dogdoku', 'bingo'], ZONES = [TZ, 'America/New_York', null];
let seed = 7; const rnd = (k) => { seed = (seed * 48271) % 2147483647; return seed % k; };
const made = [];
for (let i = 0; i < 1500; i++) {
  const at = now - rnd(200 * day), g = GAMES[rnd(4)], gid = rnd(3) ? `g${i}` : null, dev = rnd(30), who = gid ? 1 + rnd(6) : 1;
  made.push([at - 1, dev, 'open', g, dev % 2 === 0, null, ZONES[dev % 3]]);
  for (let k = 0; k < who; k++) made.push([at, (dev + k) % 30, k ? 'join' : 'start', g, (dev + k) % 2 === 0, gid, ZONES[(dev + k) % 3]]);
}
await tidy(made, 'made-up');
if (process.env.ROWS) {
  const real = JSON.parse(fs.readFileSync(process.env.ROWS, 'utf8')), last = Math.max(...real.map((r) => +r[0]));
  for (const back of [84, 95]) await tidy(real.map((r) => [+r[0] - back * day, ...r.slice(1)]), `real counts, ${back} days older`);
}
console.log('✅ usage.sql');
process.exit(0);
