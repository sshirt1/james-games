// Pocket Pet rules test: node pocket-pet/test/pet.test.js
// Checks the rules in pet.js. If a scratch Postgres is given (POCKET_PET_PG="-h /path/to/socket -p 5499 -U postgres"),
// it also loads supabase/pocket_pet.sql into a fresh database (with a stand-in for Supabase's auth)
// and checks the server does exactly what pet.js does, step by step.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../pet.js';

let passed = 0;
const test = (name, f) => { try { f(); passed++; } catch (e) { console.error('✗', name); throw e; } };
const H = 3600000;
const T0 = Date.parse('2026-12-15T15:00:00Z');
const hatched = () => P.act(P.createPet('me', 'Fluffy', { shape: 'kitty', color: 3 }, T0, 'UTC'), 'hatch', '', T0, 'UTC').pet;
const err = (f) => { try { f(); } catch (e) { return e.message; } return null; };

// ---------------------------------------------------------------- the 30-hour promise
test('a cared-for pet is fine for 30 hours', () => {
  const p = hatched();
  const a = P.settle(p, T0 + 29.99 * H);
  assert.equal(a.sick, false);
  assert.ok(P.hoursLeft(P.settle(p, T0)) >= 29.99);
  const b = P.settle(p, T0 + 30.01 * H);
  assert.equal(b.sick, true);
  assert.equal(b.streak, 0);
});
test('a tucked-in pet lasts 60 hours', () => {
  const p = P.act(hatched(), 'sleep', '', T0, 'UTC').pet;
  assert.equal(P.settle(p, T0 + 59.9 * H).sick, false);
  assert.equal(P.settle(p, T0 + 60.1 * H).sick, true);
  assert.equal(P.settle(p, T0 + 2 * H).energy, 100);
});
test('a tired pet falls asleep by itself instead of getting sick', () => {
  let p = hatched();
  p.fun = 100; p.food = 100; p.clean = 100; p.energy = 10; // awake, nearly out of energy
  const a = P.settle(p, T0 + 3 * H + 0.5 * H);              // 3 h to run out, then half an hour of sleep
  assert.equal(a.sleeping, true); assert.equal(a.sick, false);
  assert.ok(Math.abs(a.energy - 50) < 1e-6);
  assert.ok(Math.abs(a.food - (100 - 10 - 0.5 * (100 / 30) * 0.5)) < 1e-6);
});
test('care only ever makes needs go up', () => {
  for (const [a, arg] of [['feed', 'meal'], ['play', '20'], ['pet', ''], ['clean', ''], ['sleep', ''], ['feed', 'cookie']]) {
    const before = P.settle(hatched(), T0 + 20 * H);
    before.food = 50; before.coins = 100;
    const after = P.act(before, a, arg, T0 + 20 * H, 'UTC').pet;
    for (const n of P.NEEDS) assert.ok(after[n] >= before[n] - 1e-9, `${a} lowered ${n}`);
  }
});
test('the egg does not change until it hatches', () => {
  const egg = P.createPet('me', 'Egg', {}, T0, 'UTC');
  const later = P.settle(egg, T0 + 500 * H);
  assert.equal(later.food, 100); assert.equal(later.sick, false);
  assert.equal(P.stageOf(later).id, 'egg');
  assert.match(err(() => P.act(egg, 'feed', 'meal', T0, 'UTC')), /Hatch/);
});

// ---------------------------------------------------------------- growing, streaks, coins
test('growing up goes by days looked after', () => {
  let p = hatched(), t = T0;
  assert.equal(P.stageOf(p).id, 'baby'); assert.equal(p.care_days, 1); assert.equal(p.streak, 1);
  const want = { 2: 'baby', 3: 'kid', 6: 'kid', 7: 'teen', 13: 'teen', 14: 'grown' };
  for (let d = 2; d <= 14; d++) {
    t += 24 * H;
    if (P.settle(p, t).sleeping) p = P.act(p, 'wake', '', t, 'UTC').pet; // it napped by itself
    p = P.act(p, 'feed', 'meal', t, 'UTC').pet;
    p = P.act(p, 'clean', '', t, 'UTC').pet;
    p = P.act(p, 'play', '0', t, 'UTC').pet;
    assert.equal(p.care_days, d);
    if (want[d]) assert.equal(P.stageOf(p).id, want[d], `day ${d}`);
  }
  assert.equal(p.streak, 14); assert.equal(p.best_streak, 14);
});
test('one missed day keeps the streak, two missed days restart it', () => {
  let p = P.act(hatched(), 'sleep', '', T0, 'UTC').pet;
  p = P.act(p, 'pet', '', T0 + 48 * H, 'UTC').pet; // skipped a day (tucked in, so not sick)
  assert.equal(p.sick, false);
  assert.equal(p.streak, 2);
  p = P.act(p, 'pet', '', T0 + 48 * H + 72 * H, 'UTC').pet; // skipped two days: sick, and the streak starts again
  assert.equal(p.sick, true); assert.equal(p.streak, 0); assert.equal(p.best_streak, 2);
});
test('pause freezes everything, and days away don\'t break the streak', () => {
  let p = hatched();
  for (const d of [1, 2]) { if (P.settle(p, T0 + d * 24 * H).sleeping) p = P.act(p, 'wake', '', T0 + d * 24 * H, 'UTC').pet; p = P.act(p, 'feed', 'meal', T0 + d * 24 * H, 'UTC').pet; p = P.act(p, 'play', '0', T0 + d * 24 * H, 'UTC').pet; p = P.act(p, 'clean', '', T0 + d * 24 * H, 'UTC').pet; }
  assert.equal(p.streak, 3);
  const before = P.settle(p, T0 + 50 * H);
  p = P.act(p, 'pause', '', T0 + 50 * H, 'UTC').pet;
  assert.match(err(() => P.act(p, 'feed', 'meal', T0 + 60 * H, 'UTC')), /paused/);
  assert.match(err(() => P.act(p, 'pause', '', T0 + 60 * H, 'UTC')), /paused/);
  const later = P.settle(p, T0 + 50 * H + 10 * 24 * H); // ten days away
  assert.equal(later.sick, false); assert.equal(later.food, before.food); assert.equal(P.mood(later), 'sleeping');
  assert.equal(P.hoursLeft(later), Infinity);
  p = P.act(p, 'buy', 'cap', T0 + 100 * H, 'UTC').pet; // the shop still works
  p = P.act(p, 'unpause', '', T0 + 50 * H + 10 * 24 * H, 'UTC').pet;
  assert.equal(p.paused_at, null); assert.equal(p.sick, false); assert.ok(Math.abs(p.food - before.food) < 1e-9);
  assert.equal(p.streak, 4, 'coming back continues the streak'); assert.equal(p.care_days, 4);
  assert.match(err(() => P.act(p, 'unpause', '', T0 + 300 * H, 'UTC')), /Not paused/);
  assert.ok(P.settle(p, T0 + 50 * H + 10 * 24 * H + 5 * H).food < before.food, 'time runs again');
  const sick = P.settle(hatched(), T0 + 40 * H);
  assert.match(err(() => P.act(sick, 'pause', '', T0 + 40 * H, 'UTC')), /medicine/);
});
test('sick pets need medicine, which fills everything', () => {
  let p = P.settle(hatched(), T0 + 60 * H);
  assert.equal(P.mood(p), 'sick');
  assert.match(err(() => P.act(p, 'feed', 'meal', T0 + 60 * H, 'UTC')), /medicine/);
  const r = P.act(p, 'pet', '', T0 + 60 * H, 'UTC').pet;
  assert.equal(r.care_days, 1, 'a sick day does not count');
  p = P.act(p, 'medicine', '', T0 + 60 * H, 'UTC').pet;
  assert.equal(p.sick, false); assert.equal(p.food, 100); assert.equal(p.sick_count, 1);
  assert.equal(p.streak, 1); assert.equal(p.care_days, 2);
});
test('game coins are capped per game and per day', () => {
  let p = hatched();
  const coins = [];
  for (const n of ['99', '50', '50', '50']) { const r = P.act(p, 'play', n, T0, 'UTC'); p = r.pet; coins.push(r.result.coins); }
  assert.deepEqual(coins, [25, 25, 10, 0]);
  const r = P.act(p, 'play', '7', T0 + 24 * H, 'UTC');
  assert.equal(r.result.coins, 7);
  assert.equal(P.act(p, 'play', 'lots', T0, 'UTC').result.coins, 0);
});
test('one present a day', () => {
  let p = hatched();
  const r = P.act(p, 'gift', '', T0, 'UTC', () => 0.1);
  assert.equal(r.result.coins, 11); assert.ok(r.result.item);
  assert.ok(r.pet.items.includes(r.result.item));
  assert.match(err(() => P.act(r.pet, 'gift', '', T0 + H, 'UTC')), /tomorrow/);
  assert.equal(P.act(r.pet, 'gift', '', T0 + 24 * H, 'UTC', () => 0.99).result.coins, 25);
});
test('shop, hats and rooms', () => {
  let p = hatched();
  assert.match(err(() => P.act(p, 'buy', 'space', T0, 'UTC')), /120/);
  assert.match(err(() => P.act(p, 'wear', 'cap', T0, 'UTC')), /shop/);
  p = P.act(p, 'buy', 'cap', T0, 'UTC').pet;
  assert.equal(p.coins, 0);
  assert.match(err(() => P.act(p, 'buy', 'cap', T0, 'UTC')), /already/);
  assert.ok(P.CATALOG.filter((c) => c.kind === 'hat' || c.kind === 'extra').length >= 60);
  assert.ok(P.CATALOG.filter((c) => c.kind === 'room').length >= 25 && P.CATALOG.filter((c) => c.kind === 'treat').length >= 30);
  p = P.act(p, 'wear', 'cap', T0, 'UTC').pet; assert.equal(p.hat, 'cap');
  p = P.act(p, 'wear', '', T0, 'UTC').pet; assert.equal(p.hat, '');
  p.coins = 100;
  p = P.act(p, 'buy', 'glasses', T0, 'UTC').pet;
  p = P.act(p, 'wear', 'cap', T0, 'UTC').pet; p = P.act(p, 'wear', 'glasses', T0, 'UTC').pet;
  assert.equal(p.hat, 'cap'); assert.equal(p.extra, 'glasses'); // a hat and glasses together
  p = P.act(p, 'unwear', 'extra', T0, 'UTC').pet; assert.equal(p.extra, ''); assert.equal(p.hat, 'cap');
  p = P.act(p, 'unwear', 'hat', T0, 'UTC').pet; assert.equal(p.hat, '');
  assert.match(err(() => P.act(p, 'room', 'beach', T0, 'UTC')), /shop/);
  assert.match(err(() => P.act(p, 'buy', 'cookie', T0, 'UTC')), /shop/);
});
test('time zones decide the day', () => {
  const t = Date.parse('2026-12-16T03:00:00Z');
  assert.equal(P.localDay(t, 'UTC'), '2026-12-16');
  assert.equal(P.localDay(t, 'America/New_York'), '2026-12-15');
  assert.equal(P.localDay(t, 'Not/AZone'), '2026-12-16');
});
test('looks and names are cleaned up', () => {
  assert.deepEqual(P.cleanLook({ shape: 'dragon', color: 99, pattern: 'spots', eyes: 1 }), { shape: 'blob', color: 0, pattern: 'spots', eyes: 'round' });
  assert.deepEqual(P.cleanLook({ shape: 'octo', color: 19, pattern: 'socks', eyes: 'big' }), { shape: 'octo', color: 19, pattern: 'socks', eyes: 'big' });
  assert.equal(P.cleanName('  Mr   Wiggles the Great and Powerful '), 'Mr Wiggles the G');
  assert.match(err(() => P.cleanName('   ')), /name/);
});

// ---------------------------------------------------------------- the SQL does the same
const pg = process.env.POCKET_PET_PG;
if (!pg) {
  console.log(`✓ ${passed} rule tests passed (set POCKET_PET_PG to also check the SQL)`);
} else {
  const args = pg.split(/\s+/).filter(Boolean);
  process.env.PGOPTIONS = '-c client_min_messages=warning';
  const run = (sql, db = 'pocket_pet_test') => execFileSync('psql', [...args, '-d', db, '-v', 'ON_ERROR_STOP=1', '-Atqc', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  run('drop database if exists pocket_pet_test', 'postgres');
  run('create database pocket_pet_test', 'postgres');
  run(`do $$ begin create role anon; exception when others then null; end $$;
    do $$ begin create role authenticated; exception when others then null; end $$;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
    create table public.pinochle_players (id uuid primary key, name text not null);
    insert into public.pinochle_players values ('11111111-1111-1111-1111-111111111111', 'James'), ('22222222-2222-2222-2222-222222222222', 'Grandma');`);
  const file = fileURLToPath(new URL('../supabase/pocket_pet.sql', import.meta.url));
  execFileSync('psql', [...args, '-d', 'pocket_pet_test', '-v', 'ON_ERROR_STOP=1', '-q', '-f', file], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('psql', [...args, '-d', 'pocket_pet_test', '-v', 'ON_ERROR_STOP=1', '-q', '-f', file], { stdio: ['ignore', 'ignore', 'inherit'] }); // safe to re-run
  const ME = '11111111-1111-1111-1111-111111111111', GRAN = '22222222-2222-2222-2222-222222222222';
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const asUser = (uid, sql) => {
    try { return { ok: JSON.parse(run(`set test.uid = ${q(uid)}; ${sql}`)) }; }
    catch (e) { return { err: (String(e.stderr).match(/ERROR:\s+(.*)/) || [, String(e.stderr)])[1].trim() }; }
  };
  const row = (uid = ME) => JSON.parse(run(`select to_jsonb(p) from pocket_pet_pets p where owner = ${q(uid)}`));
  // Pretend `h` hours went by: move every saved time back (whole days move the saved dates too).
  const travel = (h, uid = ME) => {
    const days = h % 24 === 0 ? `, last_care_day = last_care_day - ${h / 24}, gift_day = gift_day - ${h / 24}, play_day = play_day - ${h / 24}` : '';
    run(`update pocket_pet_pets set updated_at = updated_at - interval '${h} hours', hatched_at = hatched_at - interval '${h} hours', paused_at = paused_at - interval '${h} hours'${days} where owner = ${q(uid)}`);
    if (h % 24 === 0) run(`update pocket_pet_hearts set day = day - ${h / 24}, at = at - interval '${h} hours'`);
  };
  const same = (a, b, what) => {
    for (const k of Object.keys(a)) {
      if (['updated_at', 'hatched_at', 'created_at', 'tz'].includes(k)) continue;
      if (k === 'paused_at') { assert.equal(!!b[k], !!a[k], `${what}: paused`); if (a[k]) assert.ok(Math.abs(Date.parse(a[k]) - Date.parse(b[k])) < 5000); continue; }
      const x = a[k], y = b[k];
      if (typeof x === 'number') assert.ok(Math.abs(x - y) < 0.01, `${what}: ${k} js=${x} sql=${y}`);
      else assert.deepEqual(y, x, `${what}: ${k}`);
    }
  };
  let steps = 0;
  // Do the same action in pet.js and in the SQL, from the same saved pet, and check both agree.
  const step = (action, arg = '', uid = ME) => {
    const before = row(uid);
    let js, jsErr = null;
    try { js = P.act(before, action, arg, Date.now(), 'UTC', () => 0.99); } catch (e) { jsErr = e.message; }
    const db = asUser(uid, `select pocket_pet_act(${q(action)}, ${q(arg)}, 'UTC')`);
    steps++;
    if (jsErr || db.err) { assert.equal(db.err, jsErr, `${action} ${arg}: error`); return { err: jsErr }; }
    if (action !== 'gift') same(js.pet, db.ok.pet, `${action} ${arg}`);
    else assert.ok(db.ok.result.coins >= P.GIFT_MIN && db.ok.result.coins <= P.GIFT_MAX);
    if (action !== 'gift') same(js.pet, row(uid), `${action} ${arg} (saved)`);
    return db.ok;
  };

  const cat = run(`select json_agg(json_build_object('id', id, 'kind', kind, 'price', price)) from pocket_pet_catalog()`);
  assert.deepEqual(JSON.parse(cat), P.CATALOG.map(({ id, kind, price }) => ({ id, kind, price })), 'shop matches pet.js');

  assert.match(asUser('', 'select pocket_pet_get()').err, /Not signed in/);
  assert.equal(asUser(ME, `select pocket_pet_get('UTC')`).ok.pet, null);
  const made = asUser(ME, `select pocket_pet_create('  Fluffy  ', '{"shape":"kitty","color":3,"eyes":"nope"}', 'America/New_York')`).ok.pet;
  assert.equal(made.name, 'Fluffy'); assert.deepEqual(made.look, { shape: 'kitty', color: 3, pattern: 'plain', eyes: 'round' });
  assert.equal(made.coins, P.START_COINS); assert.equal(made.tz, 'America/New_York');
  assert.match(asUser(ME, `select pocket_pet_create('Two', '{}')`).err, /already/);
  assert.equal(asUser(ME, `select pocket_pet_get('Bad/Zone')`).ok.pet.tz, 'UTC');

  step('feed', 'meal');                 // egg: hatch first
  step('hatch'); step('hatch');
  step('feed', 'meal');                 // full
  travel(10); step('feed', 'meal'); step('clean'); step('play', '0'); // everything full again
  travel(29); assert.equal(asUser(ME, `select pocket_pet_get('UTC')`).ok.pet.sick, false);
  travel(30); assert.equal(asUser(ME, `select pocket_pet_get('UTC')`).ok.pet.sick, true); // it napped by itself, so it lasted longer
  step('feed', 'meal'); step('clean'); step('sleep'); step('pet'); step('medicine'); step('medicine');
  step('sleep'); step('sleep'); travel(20); step('feed', 'meal'); step('play', '5'); step('clean'); step('wake'); step('wake');
  step('play', '99'); step('play', '50'); step('play', '50'); step('play', '50'); step('play', '-3'); step('play', 'x');
  travel(24); step('play', '7'); step('pet');
  step('buy', 'space'); step('buy', 'cookie'); step('buy', 'nope'); step('buy', 'cap'); step('buy', 'cap');
  step('wear', 'crown'); step('wear', 'cap'); step('wear', 'garden'); step('wear', ''); step('wear', 'cap');
  step('unwear', 'extra'); step('unwear', 'hat');
  step('room', 'beach'); step('room', 'home'); step('room', 'cap');
  step('feed', 'cookie'); step('feed', 'cap'); step('feed', 'pizza');
  step('gift'); step('gift'); travel(24); step('gift');
  step('style', '{"shape":"dino","color":17,"pattern":"stars","eyes":"lashes"}'); step('style', 'not json'); step('style', '[1]');
  step('rename', ' Sir  Fluff '); step('rename', '   '); step('dance');
  // streaks across missed days, while tucked in so nothing gets sick
  assert.equal(row().sick, true, 'two days without care'); step('medicine');
  step('feed', 'meal'); step('clean'); step('play', '0'); step('sleep');
  travel(48); step('pet'); step('wake'); step('feed', 'meal'); step('clean'); step('play', '0'); step('sleep');
  travel(24); step('wake'); step('feed', 'meal'); step('clean'); step('play', '0');
  // pause for a week away
  step('unpause'); step('pause'); step('pause'); step('feed', 'meal'); step('buy', 'glasses'); step('wear', 'glasses');
  travel(168); assert.equal(asUser(ME, `select pocket_pet_get('UTC')`).ok.pet.sick, false);
  step('unpause'); step('unpause'); step('pet');
  const mine = row();
  assert.equal(mine.sick, false); assert.equal(mine.paused_at, null); assert.equal(mine.extra, 'glasses'); assert.ok(mine.streak >= 3, `streak ${mine.streak}`);

  // friends' pets and hearts
  assert.match(asUser(GRAN, `select pocket_pet_send_heart(${q(ME)})`).ok.ok ? 'ok' : 'no', /ok/);
  assert.equal(asUser(GRAN, `select pocket_pet_send_heart(${q(ME)})`).ok.already, true);
  assert.match(asUser(ME, `select pocket_pet_send_heart(${q(ME)})`).err, /own pet/);
  assert.match(asUser(ME, `select pocket_pet_send_heart(${q(GRAN)})`).err, /hatched/);
  // only friends' pets are shown (jg_friends comes from stats/supabase/friends.sql)
  assert.equal(asUser(GRAN, `select pocket_pet_family('UTC')`).ok.length, 0);
  run(`create table if not exists public.jg_friends (a uuid, b uuid, status text); insert into public.jg_friends values (${q(GRAN)}, ${q(ME)}, 'friends')`);
  const fam = asUser(GRAN, `select pocket_pet_family('UTC')`).ok;
  assert.equal(fam.length, 1); assert.equal(fam[0].owner_name, 'James'); assert.equal(fam[0].sent_today, true); assert.equal(fam[0].hearts_got, 1);
  const got = asUser(ME, `select pocket_pet_get('UTC')`).ok;
  assert.equal(got.hearts.length, 1); assert.equal(got.hearts[0].name, 'Grandma');
  assert.equal(asUser(ME, `select pocket_pet_family('UTC')`).ok[0].sent_today, false);

  // the tables can't be changed directly by the page
  run(`grant usage on schema public to authenticated; grant select, update on all tables in schema public to authenticated`);
  const direct = run(`set role authenticated; set test.uid = ${q(ME)}; update pocket_pet_pets set coins = 99999 returning coins`);
  assert.equal(direct, '', 'row security blocks direct changes');
  console.log(`✓ ${passed} rule tests passed, and the SQL matched pet.js in ${steps} steps`);
}
