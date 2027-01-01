// The test page's code (match-two-players.html): see the note there. Made from secret-agents/test/two-players.js.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js';
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const Q = new URLSearchParams(location.search), GAME = Q.get('game') || 'bonus-round';
if (!/^[a-z0-9-]{1,32}$/.test(GAME)) throw new Error('bad game');
const db = new PGlite(), text = (u) => fetch(new URL(u, location.href)).then((r) => r.text());
window.log = (t) => { const p = document.createElement('div'); p.textContent = t; document.getElementById('log').prepend(p); };
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false, avatar jsonb);
create function jg_is_friend(p uuid, q uuid) returns boolean language sql as $$ select true $$; create function jg_can_see(p uuid) returns boolean language sql as $$ select true $$;
create function jg_hidden_from_me(p uuid) returns boolean language sql as $$ select false $$; create function jg_am_owner() returns boolean language sql as $$ select false $$;
create table daily_fours_progress (player_id uuid primary key, days jsonb not null default '{}');
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');`);
const extra = { 'daily-five': ['daily-five/supabase/daily_five.sql'], 'word-shake': ['word-shake/supabase/word_shake.sql', 'word-shake/supabase/word_shake_duel.sql'] }[GAME] || [];
for (const f of ['stats/supabase/async_games.sql', 'stats/supabase/medals.sql', 'stats/supabase/time_limits.sql', 'stats/supabase/rivals.sql', ...extra, 'stats/supabase/bricks.sql', 'stats/supabase/matches.sql']) {
  try { await db.exec(await text(`../../${f}`)); } catch (e) { log(`${f}: ${e.message}`); }
}
await db.exec(`create or replace function jg_async_offers_mine(p_game text default null) returns jsonb language sql as $$ select '[]'::jsonb $$;
create or replace function jg_async_people() returns jsonb language sql as $$ select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'::jsonb) from pinochle_players where id <> auth.uid() $$;`);
// ?old=1: a best-of challenge from before (like Ann and Ben's Cryptograms at 1–1, round 3 next), then matches_convert.sql turns it into a match
if (Q.get('old')) try {
  const st = GAME === 'two-truths'
    ? { v: 1, t: 'turns', o: { rounds: 3 }, r: [{ by: 0, d: { s: ['I have a cat', 'I can juggle', 'I met a king'], l: 2 }, a: 1, p: [1, 0] }, { by: 1, d: { s: ['I like pie', 'I swam a lake', 'I can fly'], l: 2 }, a: 2, p: [0, 1] }, { by: 0, d: { s: ['I was born in May', 'I have 3 sisters', 'I hate cake'], l: 1 }, a: null, p: null }] }
    : { v: 1, o: { rounds: 5, diff: 'easy', clock: '30' }, sn: ['', ''], r: [{ z: { q: 1, s: 30 }, by: 0, s: [1, 1], t: [24300, 22700] }, { z: { q: 2, s: 30 }, by: 1, s: [1, 1], t: [11200, 18700] }] };
  await db.query(`insert into jg_async_games (game, label, players, turn, state, version, created_by, summary) values ($1, $2, $3, $4, $5, 5, $6, 'Ben won round 2')`, [GAME, GAME, [A, B], GAME === 'two-truths' ? B : A, st, A]);
  await db.exec(`update jg_async_games set moved = players`);
  await db.exec(await text('../../stats/supabase/matches_convert.sql'));
  log(`converted: ${JSON.stringify((await db.query(`select status, state -> 'match' m, winners from jg_async_games order by created_at`)).rows)}`);
} catch (e) { log(`old: ${e.message}`); }
let lock = Promise.resolve();
function rpc(uid, fn, args) {
  const run = async () => {
    if (!(await db.query('select 1 from pg_proc where proname = $1', [fn])).rows.length) return { data: null, error: null };
    await db.exec(`set test.uid = '${uid}'`);
    const keys = Object.keys(args || {}).filter((k) => args[k] !== undefined);
    const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k]));
    try { const r = await db.query(`select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as x`, vals); return { data: r.rows[0]?.x ?? null, error: null }; }
    catch (e) { log(`${fn}: ${e.message}`); return { data: null, error: { message: e.message } }; }
  };
  const p = lock.then(run); lock = p.catch(() => {}); return p;
}
window.makeFake = (uid, name) => ({ createClient() {
  const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, limit() { return q; }, upsert() { return q; }, insert() { return q; },
    maybeSingle: async () => ({ data: { id: uid, name, avatar: null }, error: null }), single: async () => ({ data: null, error: null }), then(f) { return Promise.resolve({ data: [], error: null }).then(f); } };
  return { rpc: (fn, args) => rpc(uid, fn, args || {}), from: () => q,
    auth: { getSession: async () => ({ data: { session: { user: { id: uid, is_anonymous: false }, access_token: 'x' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { id: uid } } }), refreshSession: async () => ({ data: { session: { user: { id: uid } } } }) },
    functions: { invoke: async () => ({ data: null, error: null }) },
    channel() { const c = { on() { return c; }, subscribe() { return c; }, send() {}, unsubscribe() {} }; return c; }, removeChannel: async () => {}, getChannels: () => [] };
} });
const page = (await text(`../../${GAME}/index.html`))
  .replace('<head>', `<head><base href="../../${GAME}/">`)
  .replace('<script src="../pinochle/vendor/supabase.js"></' + 'script>', '<script>window.supabase = parent.makeFake(window.__uid, window.__name);</' + 'script>');
function open(uid, name, w, h) {
  const f = document.createElement('iframe'); f.width = w; f.height = h; f.title = `${name}'s screen`; f.id = name; document.getElementById('frames').append(f);
  const win = f.contentWindow, d = f.contentDocument; d.open();
  win.__uid = uid; win.__name = name;
  d.write(page.replace(`<head><base href="../../${GAME}/">`, `<head><base href="../../${GAME}/"><script>addEventListener("error", (e) => parent.log(window.__name + ": " + e.message + " " + (e.filename || "") + ":" + e.lineno)); addEventListener("unhandledrejection", (e) => parent.log(window.__name + ": " + (e.reason?.message || e.reason))); try { Object.defineProperty(window, "localStorage", { value: parent.stores.get(window.__uid), configurable: true }); } catch (x) { parent.log("storage: " + x.message); }</` + 'script>')); d.close();
}
window.stores = new Map();
for (const uid of [A, B]) {
  const mem = new Map();
  window.stores.set(uid, { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, clear: () => { mem.clear(); }, key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } });
}
const phone = Q.get('w') === 'phone';
open(A, 'Ann', 390, 664); open(B, 'Ben', phone ? 390 : 1180, phone ? 664 : 820);
document.getElementById('st').textContent = `Ready: ${GAME}. Ann on a phone (left), Ben on ${phone ? 'a phone' : 'an iPad'} (right).`;
window.sql = async (q) => (await db.query(q)).rows;
document.getElementById('rows').onclick = async () => log(JSON.stringify((await db.query(`select left(id::text, 8) id, status, (select name from pinochle_players where id = turn) turn, version v, state -> 'match' m, state -> 'ended' e, (select array_agg(name) from pinochle_players where id = any (winners)) w, summary from jg_async_games order by created_at`)).rows, null, 1));
document.getElementById('late').onclick = async () => { await db.exec(`update jg_async_games set deadline = now() - interval '1 minute' where status = 'active'`); log(`expired: ${(await db.query('select jg_async_expire() as n')).rows[0].n}`); };
document.getElementById('rec').onclick = async () => {
  for (const u of [A, B]) { await db.exec(`set test.uid = '${u}'`); log(`${u === A ? 'Ann' : 'Ben'}: ${JSON.stringify((await db.query(`select jg_rivals('${GAME}') as x`)).rows[0].x)}`); }
  log(JSON.stringify((await db.query(`select (select name from pinochle_players where id = player_id) who, kind, n from jg_brick_log where kind in ('game', 'win')`)).rows));
};
