// Tests 🧭 how people arrive: pinochle/js/arrive.js (what a page works out) and stats/supabase/arrivals.sql (in PGlite).
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && node <repo>/stats/test/arrivals.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const root = new URL('../../', import.meta.url).pathname;
const { arrival } = await import(root + 'pinochle/js/arrive.js');

// ---- the page side
const SITE = 'https://jamesgames.online/';
const A = (href, referrer = '', standalone = false) => arrival({ referrer, href: SITE + href, site: SITE, standalone });
assert.equal(A('yaniv/', SITE), null);                                              // from inside the site
assert.equal(A('yaniv/', SITE + 'index.html?x=1'), null);
assert.deepEqual(A(''), { source: 'direct', tag: null, link: 'none' });
assert.deepEqual(A('', '', true), { source: 'homescreen', tag: null, link: 'none' });
assert.equal(A('', 'https://www.google.com/').source, 'google');
assert.equal(A('', 'https://www.google.co.uk/').source, 'google');
assert.equal(A('', 'https://mail.google.com/mail/u/0/').source, 'email');
assert.equal(A('', 'https://l.facebook.com/l.php?u=xyz').source, 'facebook');
assert.equal(A('', 'https://lm.facebook.com/').source, 'facebook');
assert.equal(A('', 'https://l.instagram.com/').source, 'instagram');
assert.equal(A('', 'https://t.co/abc').source, 'x');
assert.equal(A('', 'https://www.bing.com/search?q=games').source, 'bing');
assert.equal(A('', 'android-app://com.google.android.gm/').source, 'email');
assert.equal(A('', 'android-app://com.whatsapp/').source, 'whatsapp');
assert.equal(A('', 'android-app://com.example.reader/').source, 'com.example.reader');
assert.equal(A('', 'https://blog.news.example.co.uk/some/post?id=7').source, 'example.co.uk');   // only the bare domain
assert.equal(A('', 'https://www.example.com/a/b').source, 'example.com');
assert.equal(A('?fbclid=abc').source, 'facebook');
assert.equal(A('?utm_source=Newsletter!&utm_medium=x').tag, 'newsletter');
assert.equal(A('?ref=School_Group').tag, 'school_group');
// what kind of link, never the code in it
assert.deepEqual(A('yaniv/?join=ABCDE'), { source: 'direct', tag: null, link: 'room' });
assert.equal(A('bingo/?watch=ABCDE').link, 'room');
assert.equal(A('word-garden/?g=123').link, 'game');
assert.equal(A('brain-wager/?t=QUIZ12').link, 'quiz');
assert.equal(A('night/?id=5').link, 'night');
assert.equal(A('groups/?join=xyz').link, 'group');
assert.equal(A('stats/?group=5').link, 'none');
assert.equal(A('color-corner/?pic=abc').link, 'share');
assert.equal(A('firework-night/#show=abc').link, 'share');
assert.equal(A('yaniv/?join=').link, 'none');
// the old address under a sub-path still works
assert.equal(A('challenge/?c=0123456789abcdef').link, 'challenge');
assert.equal(arrival({ referrer: '', href: 'https://sshirt1.github.io/james-games/night/?id=4', site: 'https://sshirt1.github.io/james-games/', standalone: false }).link, 'night');
assert.equal(arrival({ referrer: 'not a url', href: 'nope', site: SITE }), null);

// ---- the database side
const { PGlite } = await import(createRequire('/tmp/pg/').resolve('@electric-sql/pglite'));
const J = '00000000-0000-0000-0000-00000000000a', TZ = 'America/Chicago';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema cron;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
  create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
  create table pinochle_players (id uuid primary key, name text, created_at timestamptz default now());
  insert into pinochle_players values ('${J}', 'James');`);
await db.exec(fs.readFileSync(root + 'stats/supabase/usage.sql', 'utf8'));
const SQL = fs.readFileSync(root + 'stats/supabase/arrivals.sql', 'utf8');
await db.exec(SQL); await db.exec(SQL);   // safe to run again
await db.exec(`insert into jg_owners (player_id) values ('${J}')`);
const one = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const arrive = (dev, source, link = 'none', isNew = false, tag = null, page = 'home', tz = TZ) =>
  db.query('select jg_arrive($1, $2, $3, $4, $5, $6, $7)', [dev, source, tag, link, page, isNew, tz]);
const log = (dev, kind, game, gid) => db.query('select jg_log($1, $2, $3, false, $4, $5)', [dev, kind, game, gid, TZ]);
const count = () => one('select count(*)::int from jg_arrivals');

await arrive('phonephone1', 'google', 'none', true);
await arrive('phonephone1', 'google', 'none', true);        // twice in 30 minutes: once
await arrive('phonephone1', 'homescreen');                  // another way in counts
await arrive('ipadipadip2', 'direct', 'room', true, null, 'yaniv');
await arrive('laptoplap33', 'facebook', 'none', true, 'Spring_Promo');
await arrive('servermach4', 'google', 'none', true, null, 'home', 'Etc/UTC');   // a test browser on a server
await arrive('badbad', 'google');                           // not a device number
await arrive('oddoddodd55', 'not a site');
await arrive('oddoddodd66', 'google', 'secret-code', true); // an odd link kind becomes 'none'
assert.equal(await count(), 5);
assert.equal(await one(`select link from jg_arrivals where device = 'oddoddodd66'`), 'none');
assert.equal(await one(`select tag from jg_arrivals where device = 'laptoplap33'`), 'spring_promo');

// a game started or joined within a day marks the arrival as played; opening pages doesn't
await log('ipadipadip2', 'open', 'yaniv', null);
assert.equal(await one(`select played_at is null from jg_arrivals where device = 'ipadipadip2'`), true);
await log('ipadipadip2', 'join', 'yaniv', 'g1');
assert.equal(await one(`select played_at is not null from jg_arrivals where device = 'ipadipadip2'`), true);
await log('phonephone1', 'start', 'comet-keys', 'g2');
assert.equal(await one(`select count(*)::int from jg_arrivals where device = 'phonephone1' and played_at is not null`), 2);
await db.exec(`update jg_arrivals set at = now() - interval '2 days' where device = 'laptoplap33'`);
await log('laptoplap33', 'start', 'yaniv', 'g3');           // too long after arriving
assert.equal(await one(`select played_at is null from jg_arrivals where device = 'laptoplap33'`), true);
await db.exec(`update jg_arrivals set at = now() where device = 'laptoplap33'`);

// only owners see the numbers
await assert.rejects(one(`select jg_usage_arrivals('${TZ}')`), /not_owner/);
await db.exec(`set test.uid = '${J}'`);
const r = await one(`select jg_usage_arrivals('${TZ}')`);
assert.ok(r.since);
for (const k of ['today', 'week', 'month', 'all']) {
  const p = r.periods[k];
  assert.deepEqual([p.devices, p.new, p.played, p.newPlayed], [4, 4, 2, 2], k);
  assert.deepEqual(p.sources.map((x) => [x.key, x.devices, x.new, x.played]),
    [['google', 2, 2, 1], ['direct', 1, 1, 1], ['facebook', 1, 1, 0], ['homescreen', 1, 0, 1]], k);
  assert.deepEqual(p.links.map((x) => [x.key, x.devices, x.played]), [['room', 1, 1]]);
  assert.deepEqual(p.tags.map((x) => [x.key, x.devices]), [['spring_promo', 1]]);
  assert.deepEqual(p.pages.map((x) => [x.key, x.devices]), [['home', 3], ['yaniv', 1]]);
}
// tidying old usage rows never touches arrivals
await db.exec(`update jg_usage set at = now() - interval '200 days'`);
await one('select jg_usage_tidy()');
assert.equal((await one(`select jg_usage_arrivals('${TZ}')`)).periods.all.played, 2);

// nobody can read the table, and the website can only call jg_arrive
for (const role of ['anon', 'authenticated']) {
  assert.equal(await one(`select has_table_privilege('${role}', 'jg_arrivals', 'select, insert, update, delete')`), false);
  assert.equal(await one(`select has_function_privilege('${role}', 'jg_arrive(text, text, text, text, text, boolean, text)', 'execute')`), true);
}
assert.equal(await one(`select has_function_privilege('anon', 'jg_usage_arrivals(text)', 'execute')`), false);
console.log('✅ arrivals: all good');
