// The test page's code (two-players.html): see the note there.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js';
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const db = new PGlite(), text = (u) => fetch(new URL(u, location.href)).then((r) => r.text());
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table pinochle_players (id uuid primary key, name text, hidden boolean default false, avatar jsonb);
insert into pinochle_players values ('${A}', 'Ann'), ('${B}', 'Ben');`);
for (const f of ['../../stats/supabase/async_games.sql', '../../stats/supabase/time_limits.sql', '../../stats/supabase/rivals.sql', '../supabase/letter_lists.sql', '../supabase/letter_lists_duel.sql']) await db.exec(await text(f));
await db.exec(`create or replace function jg_async_offers_mine(p_game text default null) returns jsonb language sql as $$ select '[]'::jsonb $$;
create or replace function jg_async_people() returns jsonb language sql as $$ select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'::jsonb) from pinochle_players where id <> auth.uid() $$;`);
let lock = Promise.resolve();
function rpc(uid, fn, args) {
  const run = async () => {
    if (!(await db.query('select 1 from pg_proc where proname = $1', [fn])).rows.length) return { data: null, error: null };
    await db.exec(`set test.uid = '${uid}'`);
    const keys = Object.keys(args || {}).filter((k) => args[k] !== undefined);
    const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k]));
    try { const r = await db.query(`select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as x`, vals); return { data: r.rows[0]?.x ?? null, error: null }; }
    catch (e) { return { data: null, error: { message: e.message } }; }
  };
  const p = lock.then(run); lock = p.catch(() => {}); return p;
}
window.makeFake = (uid, name) => ({ createClient() {
  const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
    maybeSingle: async () => ({ data: { id: uid, name, avatar: null }, error: null }), single: async () => ({ data: null, error: null }), then(f) { return Promise.resolve({ data: [], error: null }).then(f); } };
  return { rpc: (fn, args) => rpc(uid, fn, args || {}), from: () => q,
    auth: { getSession: async () => ({ data: { session: { user: { id: uid, is_anonymous: false }, access_token: 'x' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}), getUser: async () => ({ data: { user: { id: uid } } }), refreshSession: async () => ({}) },
    functions: { invoke: async () => ({ data: null, error: null }) },
    channel() { const c = { on() { return c; }, subscribe() { return c; }, send() {}, unsubscribe() {} }; return c; }, removeChannel: async () => {}, getChannels: () => [] };
} });
const page = (await text('../index.html'))
  .replace('<head>', '<head><base href="../">')
  .replace('<script src="../pinochle/vendor/supabase.js"></' + 'script>', '<script>window.supabase = parent.makeFake(window.__uid, window.__name);</' + 'script>');
function open(uid, name, w, h) {
  const f = document.createElement('iframe'); f.width = w; f.height = h; f.title = `${name}'s screen`; document.getElementById('frames').append(f);
  const win = f.contentWindow, d = f.contentDocument; d.open();
  win.__uid = uid; win.__name = name;
  d.write(page.replace('<head><base href="../">', '<head><base href="../"><script>addEventListener("error", (e) => parent.log(window.__name + ": " + e.message + " " + (e.filename || "") + ":" + e.lineno)); addEventListener("unhandledrejection", (e) => parent.log(window.__name + ": " + (e.reason?.message || e.reason))); try { Object.defineProperty(window, "localStorage", { value: parent.stores.get(window.__uid), configurable: true }); } catch (x) { parent.log("storage: " + x.message); }</' + 'script>')); d.close();
}
window.stores = new Map();
window.log = (t) => { const p = document.createElement('div'); p.textContent = t; document.getElementById('maps').append(p); };
for (const [uid, name] of [[A, 'Ann'], [B, 'Ben']]) { const mem = new Map(); window.stores.set(uid, { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear(), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } }); window.stores.get(uid).setItem('pinochle.account', JSON.stringify({ id: uid, name })); }
open(A, 'Ann', 390, 664); open(B, 'Ben', 1180, 820);
document.getElementById('st').textContent = 'Ready: Ann on a phone (left), Ben on an iPad (right).';
document.getElementById('mp').onclick = async () => {
  const r = (await db.query(`select d.player_id, d.plays from letter_lists_duels d join jg_async_games g on g.id = d.game_id order by g.created_at desc, d.player_id limit 2`)).rows;
  document.getElementById('maps').textContent = !r.length ? 'No game yet.' : r.map((x) => `${x.player_id === A ? 'Ann' : 'Ben'}: ${x.plays.map((p) => p.a.join(', ')).join(' | ')}`).join('\n');
};
window.db = db;
