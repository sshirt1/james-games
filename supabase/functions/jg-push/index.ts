// James Games notifications: "It's your move!" on phones, iPads and computers that turned on 🔔.
// A Supabase Edge Function (Deno). No libraries: web push is done here with the built-in WebCrypto.
//
// Deploy: Supabase → Edge Functions → Deploy a new function → name it jg-push → paste this file → Deploy,
// then in the function's Settings turn OFF "Verify JWT" (this function checks the sign-in itself).
// Or with the CLI: supabase functions deploy jg-push --no-verify-jwt
// Needs stats/supabase/async_games.sql. No keys to set up: the first time it runs it makes its own
// notification keys and keeps them in the jg_push_keys table.
//
// POST { action: 'key' }                → { publicKey }   (the site needs it to subscribe a device)
// POST { action: 'notify', game: id }   → { sent }        (called by the site after every move, signed in)
//   Sends to the player whose move it is now, or to everyone else when the game is over, once per move.
// POST { action: 'resume', paused: id } → { sent }        (a paused live game was just re-opened, signed in)
//   Tells the other players that the host is ready and they can join (stats/supabase/paused_games.sql).
// POST { action: 'invite', ids: [id] }  → { sent }        (invites to a live game you just made, signed in)
//   "Ann invited you to play Yaniv!", opening the room (stats/supabase/friends.sql). Each invite once.
// POST { action: 'friend', to: id }     → { sent }        (you just asked someone to be friends, signed in)
//   "Ann wants to be your friend". Each request once.
// POST { action: 'gift', id }           → { sent }        (you just sent a friend 🎁 Bricks, signed in)
//   "Ann sent you 5 Bricks!" (stats/supabase/bricks.sql). At most one every 8 hours for each player, however many gifts come.
// POST { action: 'group', group: id, ids: [id] } → { sent } (you just added friends to a 👥 group, signed in)
//   "Ann added you to 🏢 Work team". Each add once (stats/supabase/groups.sql).
// POST { action: 'night', id }          → { sent }        (you just planned a 📅 game night, signed in)
//   "📅 Ann planned a game night: 🃏 Yaniv, Fri, Dec 26, 7:00 PM CST" to everyone invited, once (game_nights.sql).
// POST { action: 'night_open', id }     → { sent }        (you just opened a game night's room, signed in)
//   "🎉 The 🃏 Yaniv room is open!", with a link straight into the room. At most once every 30 minutes.
// POST { action: 'night_cancel', id }   → { sent }        (the host just cancelled a game night, signed in). Once.
// POST { action: 'nights_due' }         → { sent }        (no sign-in: run every 5 minutes by game_nights_cron.sql)
//   "⏰ 🃏 Yaniv starts in 15 minutes!" for game nights starting soon. Each game night once, so calling it often is safe.
// POST { action: 'trivia_due' }         → { sent }        (no sign-in: run every 5 minutes by brain-wager/supabase/brain_wager_cron.sql)
//   🧠 Brain Wager: "Round 2 of Office Cup is ready!" when a tournament round opens, and "closes soon" to players who
//   haven't finished a round (brain_wager_due() claims each one once, so calling it often is safe).
// POST { action: 'async_due' }         → { sent }        (no sign-in: run every 10 minutes by stats/supabase/time_limits_cron.sql)
//   ⏰ take-your-time games and challenges: "time is almost up" to whoever still has to move, and "… ran out of time" to
//   everyone in a game that just ended that way (jg_async_due() claims each one once, so calling it often is safe).
// POST { action: 'extra_due' }         → { sent }        (no sign-in: run every 10 minutes by stats/supabase/notify_prefs_cron.sql)
//   ⌛ "Your Bricks disappear in an hour" (jg_gifts_due) and 🧩 the daily puzzles reminder at the player's own hour
//   (jg_daily_due). Both claim each one once, so calling it often is safe.
// POST { action: 'feedback', id: n }    → { sent }        (someone just sent 💬 Feedback; guests too)
//   Tells the site owners who have alerts on (stats/supabase/feedback.sql). Each item once, only while it's new.
//
// 🔔 Every send names its kind (KINDS in notifications/index.html), and only players who want that kind get it
// (jg_push_who in stats/supabase/notify_prefs.sql: switched on, or never changed and on by default). Owner alerts
// (feedback) have their own switch in the 📬 Inbox.

const SITE = (globalThis.Deno?.env.get('SITE_URL')) || 'https://sshirt1.github.io/james-games/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const enc = new TextEncoder();
const b64u = (buf) => {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
};

// ---------------------------------------------------------------- web push (RFC 8291 + RFC 8292)
export async function makeVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const publicKey = b64u(concat(new Uint8Array([4]), fromB64u(jwk.x), fromB64u(jwk.y)));
  return { publicKey, privateJwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d } };
}

async function vapidHeader(endpoint, keys) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })));
  const key = await crypto.subtle.importKey('jwk', { ...keys.privateJwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

// Encrypt a message for one subscription ("aes128gcm" content coding).
export async function encryptPayload(sub, text) {
  const uaPublic = fromB64u(sub.p256dh), authSecret = fromB64u(sub.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

export async function sendPush(sub, payload, keys, topic) {
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const headers = {
    Authorization: await vapidHeader(sub.endpoint, keys),
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal',
  };
  if (topic) headers.Topic = topic;
  const res = await fetch(sub.endpoint, { method: 'POST', headers, body });
  return res.status;
}

// ---------------------------------------------------------------- the database (with the service key)
function env() {
  const D = globalThis.Deno.env;
  let key = D.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) { try { key = Object.values(JSON.parse(D.get('SUPABASE_SECRET_KEYS') || '{}'))[0]; } catch (e) { /* */ } }
  return { url: D.get('SUPABASE_URL'), key };
}
async function db(path, init = {}) {
  const { url, key } = env();
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(init.headers || {}) };
  if (/^eyJ/.test(key)) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${url}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: ${res.status} ${await res.text()}`);
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

async function getKeys() {
  let rows = await db('jg_push_keys?id=eq.1&select=public_key,private_jwk');
  if (!rows.length) {
    const k = await makeVapidKeys();
    await db('jg_push_keys', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({ id: 1, public_key: k.publicKey, private_jwk: k.privateJwk }) });
    rows = await db('jg_push_keys?id=eq.1&select=public_key,private_jwk');   // another call may have made them first
  }
  return { publicKey: rows[0].public_key, privateJwk: rows[0].private_jwk };
}

async function signedInUser(req) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer eyJ/.test(auth)) return null;
  const { url, key } = env();
  const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: auth } });
  if (!res.ok) return null;
  return (await res.json())?.id || null;
}

// 🔔 Only the players who want this kind of notification (stats/supabase/notify_prefs.sql). If the check can't be made
// (say, the SQL isn't in yet), everyone still gets it, as before.
async function wanting(players, kind) {
  players = [...new Set((players || []).filter((p) => /^[0-9a-f-]{36}$/.test(String(p))))];
  if (!kind || !players.length) return players;
  try { return (await db('rpc/jg_push_who', { method: 'POST', body: JSON.stringify({ p_ids: players, p_kind: kind }) })) || []; }
  catch (e) { console.warn('push prefs', e.message); return players; }
}

async function sendTo(players, payload, topic, kind) {
  players = await wanting(players, kind);
  if (!players.length) return 0;
  const keys = await getKeys();
  const subs = await db(`jg_push_subs?player_id=in.(${players.join(',')})&select=endpoint,player_id,p256dh,auth`);
  let sent = 0;
  for (const s of subs) {
    try {
      const status = await sendPush(s, payload, keys, topic);
      if (status === 404 || status === 410) await db(`jg_push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
      else if (status < 300) sent++;
      else console.warn('push refused', status, new URL(s.endpoint).host);
    } catch (e) { console.warn('push failed', e.message); }
  }
  return sent;
}

async function notifyResume(id, me) {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) return { sent: 0 };
  const [g] = await db(`jg_paused_games?id=eq.${id}&select=id,game,label,players,status,host,code,updated_at`);
  if (!g || g.status !== 'open' || g.host !== me || !g.code || Date.now() - Date.parse(g.updated_at) > 5 * 60000) return { sent: 0 };
  // claim the notification: at most one per paused game every 10 minutes, so it can't be used to spam anyone
  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const claimed = await db(`jg_paused_games?id=eq.${id}&host=eq.${me}&or=(notified_at.is.null,notified_at.lt.${encodeURIComponent(since)})&select=id`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const [host] = await db(`pinochle_players?id=eq.${me}&select=name`);
  const to = g.players.filter((p) => p !== me);
  if (!to.length) return { sent: 0 };
  const sent = await sendTo(to, {
    title: g.label || 'James Games',
    body: `${host?.name || 'Someone'} is ready to finish your paused game! Tap to join.`,
    url: `${g.game}/?join=${encodeURIComponent(g.code)}`,
    tag: 'p' + g.id,
  }, 'p' + g.id.replace(/-/g, '').slice(0, 31), 'resume');
  return { sent };
}

// 📨 Invites to a live game (jg_invite in stats/supabase/friends.sql): only the sender's own, new invites, each once.
async function notifyInvites(ids, me) {
  ids = (Array.isArray(ids) ? ids : []).filter((x) => /^[0-9a-f-]{36}$/.test(String(x))).slice(0, 20);
  if (!ids.length) return { sent: 0 };
  const since = new Date(Date.now() - 5 * 60000).toISOString();
  const claimed = await db(`jg_invites?id=in.(${ids.join(',')})&from_id=eq.${me}&pushed_at=is.null&created_at=gt.${encodeURIComponent(since)}&select=id,to_id,game,label,code`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const [from] = await db(`pinochle_players?id=eq.${me}&select=name`);
  let sent = 0;
  for (const i of claimed) {
    const name = (i.label || '').split(' ').slice(1).join(' ') || i.label || 'a game';
    sent += await sendTo([i.to_id], {
      title: `📨 ${from?.name || 'A friend'} invited you!`,
      body: `Come play ${name}. Tap to join the game.`,
      url: `${i.game}/?join=${encodeURIComponent(i.code)}`,
      tag: 'i' + i.id,
    }, 'i' + i.id.replace(/-/g, '').slice(0, 31), 'invite');
  }
  return { sent };
}

// 👥 A friend request: tell the person who was asked, once.
async function notifyFriend(to, me) {
  if (!/^[0-9a-f-]{36}$/.test(String(to))) return { sent: 0 };
  const since = new Date(Date.now() - 5 * 60000).toISOString();
  const claimed = await db(`jg_friends?a=eq.${me}&b=eq.${to}&status=eq.asked&notified_at=is.null&created_at=gt.${encodeURIComponent(since)}&select=a`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const [from] = await db(`pinochle_players?id=eq.${me}&select=name`);
  const sent = await sendTo([to], {
    title: '👥 New friend request',
    body: `${from?.name || 'Someone'} wants to be your friend on James Games. Tap to say yes or no.`,
    url: './#friends',
    tag: 'f' + me,
  }, 'f' + me.replace(/-/g, '').slice(0, 31), 'friend');
  return { sent };
}

// 🎁 Bricks from a friend (jg_gift_send in stats/supabase/bricks.sql). Several gifts in a row only buzz once.
async function notifyGift(id, me) {
  if (!isId(id)) return { sent: 0 };
  const mine = `jg_brick_gifts?id=eq.${id}&from_id=eq.${me}&pushed_at=is.null&collected_at=is.null&created_at=gt.${encodeURIComponent(minutesAgo(5))}&select=to_id,n`;
  const [g] = await db(mine);
  if (!g) return { sent: 0 };
  const lately = await db(`jg_brick_gifts?to_id=eq.${g.to_id}&pushed_at=gt.${encodeURIComponent(minutesAgo(8 * 60))}&select=id&limit=1`);
  if (lately.length) return { sent: 0 };
  const claimed = await db(mine, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const sent = await sendTo([g.to_id], {
    title: `🎁 ${(await nameOf(me)) || 'A friend'} sent you ${g.n} Bricks!`,
    body: 'Tap to collect them. They wait for 24 hours.',
    url: './#gifts',
    tag: 'gift',
  }, 'gift', 'gift');
  return { sent };
}

// ---------------------------------------------------------------- 👥 groups and 📅 game nights
const isId = (x) => /^[0-9a-f-]{36}$/.test(String(x));
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const nameOf = async (id) => (await db(`pinochle_players?id=eq.${id}&select=name`))?.[0]?.name || '';
// "Fri, Dec 26, 7:00 PM CST" in the host's time zone (the night's own page shows each person's own time).
export function whenText(iso, tz) {
  const o = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
  try { return new Date(iso).toLocaleString('en-US', { ...o, timeZone: tz || 'UTC' }); } catch (e) { return new Date(iso).toLocaleString('en-US', { ...o, timeZone: 'UTC' }); }
}
const gameName = (label, game) => label || game || 'a game';
// Everyone invited to a game night, but not `skip` and not the people who said they can't come.
async function nightPeople(n, skip = null) {
  const ids = await db('rpc/jg_night_people_ids', { method: 'POST', body: JSON.stringify({ p_id: n.id }) }) || [];
  const no = new Set(((await db(`jg_night_people?night_id=eq.${n.id}&answer=eq.no&select=player_id`)) || []).map((r) => r.player_id));
  return ids.filter((p) => p !== skip && !no.has(p));
}
const NIGHT_COLS = 'id,host,game,label,starts_at,tz,code,room,group_id,cancelled';
const topicOf = (prefix, id) => prefix + id.replace(/-/g, '').slice(0, 31);

async function notifyGroup(group, ids, me) {
  if (!isId(group)) return { sent: 0 };
  ids = (Array.isArray(ids) ? ids : []).filter(isId).slice(0, 30);
  if (!ids.length) return { sent: 0 };
  const claimed = await db(`jg_group_members?group_id=eq.${group}&player_id=in.(${ids.join(',')})&added_by=eq.${me}&status=eq.invited&notified_at=is.null&created_at=gt.${encodeURIComponent(minutesAgo(5))}&select=player_id`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const [g] = await db(`jg_groups?id=eq.${group}&select=name,emoji`);
  const from = await nameOf(me);
  const sent = await sendTo(claimed.map((r) => r.player_id), {
    title: `${g?.emoji || '👥'} ${from || 'A friend'} added you to a group`,
    body: `Join ${g?.name || 'the group'} on James Games to see each other’s scores and plan game nights. Tap to say yes or no.`,
    url: `groups/?id=${group}`,
    tag: 'g' + group,
  }, topicOf('g', group), 'group');
  return { sent };
}

async function notifyNight(id, me) {
  if (!isId(id)) return { sent: 0 };
  const claimed = await db(`jg_game_nights?id=eq.${id}&host=eq.${me}&cancelled=eq.false&invited_at=is.null&created_at=gt.${encodeURIComponent(minutesAgo(10))}&select=${NIGHT_COLS}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ invited_at: new Date().toISOString() }) });
  const n = claimed?.[0];
  if (!n) return { sent: 0 };
  const to = await nightPeople(n, me);
  if (!to.length) return { sent: 0 };
  const sent = await sendTo(to, {
    title: `📅 ${(await nameOf(me)) || 'A friend'} planned a game night!`,
    body: `${gameName(n.label, n.game)}, ${whenText(n.starts_at, n.tz)}. Tap to say if you’re coming and add it to your calendar.`,
    url: `night/?id=${n.id}`,
    tag: 'n' + n.id,
  }, topicOf('n', n.id), 'night');
  return { sent };
}

async function notifyNightOpen(id, me) {
  if (!isId(id)) return { sent: 0 };
  const [n0] = await db(`jg_game_nights?id=eq.${id}&select=${NIGHT_COLS},opened_at`);
  if (!n0 || n0.cancelled || !n0.room || !n0.opened_at || Date.now() - Date.parse(n0.opened_at) > 10 * 60000) return { sent: 0 };
  const everyone = await db('rpc/jg_night_people_ids', { method: 'POST', body: JSON.stringify({ p_id: id }) }) || [];
  if (!everyone.includes(me)) return { sent: 0 };
  const claimed = await db(`jg_game_nights?id=eq.${id}&or=(open_pushed_at.is.null,open_pushed_at.lt.${encodeURIComponent(minutesAgo(30))})&select=${NIGHT_COLS}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ open_pushed_at: new Date().toISOString() }) });
  const n = claimed?.[0];
  if (!n) return { sent: 0 };
  const to = await nightPeople(n, me);
  if (!to.length) return { sent: 0 };
  const sent = await sendTo(to, {
    title: `🎉 The ${gameName(n.label, n.game)} room is open!`,
    body: `${(await nameOf(me)) || 'Someone'} is waiting for you. Tap to join the game night.`,
    url: `${n.game}/?join=${encodeURIComponent(n.room)}`,
    tag: 'n' + n.id,
  }, topicOf('n', n.id), 'night_soon');
  return { sent };
}

async function notifyNightCancel(id, me) {
  if (!isId(id)) return { sent: 0 };
  const claimed = await db(`jg_game_nights?id=eq.${id}&host=eq.${me}&cancelled=eq.true&cancel_pushed_at=is.null&starts_at=gt.${encodeURIComponent(minutesAgo(60))}&select=${NIGHT_COLS}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ cancel_pushed_at: new Date().toISOString() }) });
  const n = claimed?.[0];
  if (!n) return { sent: 0 };
  const to = await nightPeople(n, me);
  if (!to.length) return { sent: 0 };
  const sent = await sendTo(to, {
    title: '❌ Game night cancelled',
    body: `${(await nameOf(me)) || 'The host'} cancelled ${gameName(n.label, n.game)} on ${whenText(n.starts_at, n.tz)}.`,
    url: `night/?id=${n.id}`,
    tag: 'n' + n.id,
  }, topicOf('n', n.id), 'night');
  return { sent };
}

// ⏰ Reminders for game nights starting in the next 16 minutes (or that started in the last 10), each once.
async function nightsDue() {
  const soon = new Date(Date.now() + 16 * 60000).toISOString();
  const claimed = await db(`jg_game_nights?cancelled=eq.false&reminded_at=is.null&starts_at=lte.${encodeURIComponent(soon)}&starts_at=gte.${encodeURIComponent(minutesAgo(10))}&select=${NIGHT_COLS}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ reminded_at: new Date().toISOString() }) }) || [];
  let sent = 0;
  for (const n of claimed.slice(0, 50)) {
    const to = await nightPeople(n);
    if (!to.length) continue;
    const mins = Math.round((Date.parse(n.starts_at) - Date.now()) / 60000);
    sent += await sendTo(to, {
      title: mins > 1 ? `⏰ ${gameName(n.label, n.game)} starts in ${mins} minutes!` : `⏰ ${gameName(n.label, n.game)} is starting!`,
      body: 'Game night is almost here. Tap to see who’s coming and join the room.',
      url: `night/?id=${n.id}`,
      tag: 'n' + n.id,
    }, topicOf('n', n.id), 'night_soon');
  }
  return { sent };
}

// 💬 New feedback: tell the owners who want alerts (jg_owners.feedback_alerts), once per item, only in its first
// few minutes, so the button can't be used to send anything else.
const FB_KIND = { bug: '🐞 Bug report', idea: '💡 New idea', other: '💬 New feedback' };
async function notifyFeedback(id) {
  if (!/^[0-9]{1,15}$/.test(String(id))) return { sent: 0 };
  const since = new Date(Date.now() - 5 * 60000).toISOString();
  const claimed = await db(`jg_feedback?id=eq.${id}&pushed_at=is.null&at=gt.${encodeURIComponent(since)}&select=id,kind,game,message,from_name`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  if (!claimed?.length) return { sent: 0 };
  const f = claimed[0];
  const owners = (await db('jg_owners?feedback_alerts=is.true&select=player_id')).map((o) => o.player_id);
  if (!owners.length) return { sent: 0 };
  const where = f.game === 'site' ? 'the whole site' : f.game;
  const text = String(f.message || '').replace(/\s+/g, ' ');
  const sent = await sendTo(owners, {
    title: `${FB_KIND[f.kind] || FB_KIND.other} · ${where}`,
    body: (f.from_name ? `${f.from_name}: ` : '') + (text.length > 140 ? text.slice(0, 137) + '…' : text),
    url: 'inbox/',
    tag: 'fb' + f.id,
  }, 'fb' + f.id);
  return { sent };
}

// 🧠 Brain Wager rounds that just opened or close soon (brain-wager/supabase/brain_wager.sql brain_wager_due), each once.
async function triviaDue() {
  const due = (await db('rpc/brain_wager_due', { method: 'POST', body: '{}' })) || [];
  let sent = 0;
  for (const d of due.slice(0, 100)) {
    const to = (d.to || []).filter(isId);
    if (!to.length || !/^[A-Z0-9]{6}$/.test(String(d.code))) continue;
    const round = d.rounds > 1 ? `Round ${d.no} of ${d.name}` : d.name;
    const hours = Math.max(1, Math.round((Date.parse(d.closesAt) - Date.now()) / 3600000));
    sent += await sendTo(to, d.kind === 'soon' ? {
      title: `⏰ ${round} closes soon`,
      body: `About ${hours} hour${hours === 1 ? '' : 's'} left to play. Tap to take your turn.`,
      url: `brain-wager/?t=${d.code}`,
      tag: `bw${d.code}${d.no}`,
    } : {
      title: `🧠 ${round} is ready!`,
      body: 'A new Brain Wager quiz is waiting for you. Tap to play.',
      url: `brain-wager/?t=${d.code}`,
      tag: `bw${d.code}${d.no}`,
    }, `bw${d.code}${d.no}`, d.kind === 'soon' ? 'trivia_soon' : 'trivia');
  }
  return { sent };
}

async function asyncDue() {
  const due = (await db('rpc/jg_async_due', { method: 'POST', body: '{}' })) || [];
  let sent = 0;
  for (const d of due.slice(0, 200)) {
    if (!isId(d.id) || !/^[a-z0-9-]{1,32}$/.test(String(d.game))) continue;
    const url = `${d.game}/?g=${d.id}`, title = d.label || 'James Games';
    if (d.kind === 'soon') {
      const to = (d.to || []).filter(isId); if (!to.length) continue;
      const hours = Math.max(1, Math.round((Date.parse(d.deadline) - Date.now()) / 3600000));
      sent += await sendTo(to, { title, body: `⏰ About ${hours} hour${hours === 1 ? '' : 's'} left to make your move. Tap to play.`, url, tag: d.id }, d.id.replace(/-/g, ''), 'clock');
    } else if (d.kind === 'late') {
      const all = (d.to || []).filter(isId), won = (d.winners || []).filter(isId), solo = won.length === 1;
      if (solo) sent += await sendTo(won, { title, body: `${d.summary || '⏰ Time ran out.'} 🏆 You win!`, url, tag: d.id }, d.id.replace(/-/g, ''), 'result');
      const rest = all.filter((p) => !solo || !won.includes(p));
      if (rest.length) sent += await sendTo(rest, { title, body: d.summary || '⏰ Time ran out.', url, tag: d.id }, d.id.replace(/-/g, ''), 'result');
    }
  }
  return { sent };
}

// ⌛ Bricks about to disappear and 🧩 today's puzzles (stats/supabase/notify_prefs.sql), for the players who asked.
const PUZZLES = { fours: '🧩 Daily Fours', five: '🔤 Daily Five', sudogku: '🐶 Daily Sudogku' };
export function dailyText(left) {
  const names = (left || []).map((k) => PUZZLES[k]).filter(Boolean);
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  return { title: '🧩 Today’s puzzles are ready!', body: `${list} ${names.length === 1 ? 'is' : 'are'} waiting for you. Tap to play.` };
}
async function extraDue() {
  let sent = 0;
  const gifts = (await db('rpc/jg_gifts_due', { method: 'POST', body: '{}' }).catch((e) => { console.warn(e.message); return []; })) || [];
  for (const g of gifts.slice(0, 200)) {
    if (!isId(g.to)) continue;
    const mins = Math.max(1, Math.round(Number(g.mins) || 60)), n = Math.max(1, Math.round(Number(g.n) || 1));
    sent += await sendTo([g.to], {
      title: `⌛ Your ${n} Bricks disappear soon!`,
      body: `A friend’s gift is waiting. Collect it in the next ${mins >= 55 ? 'hour' : `${mins} minutes`} or it’s gone.`,
      url: './#gifts',
      tag: 'gift',
    }, 'gift', 'gift_end');
  }
  const daily = (await db('rpc/jg_daily_due', { method: 'POST', body: '{}' }).catch((e) => { console.warn(e.message); return []; })) || [];
  for (const d of daily.slice(0, 500)) {
    const t = isId(d.to) && dailyText(d.left);
    if (!t) continue;
    sent += await sendTo([d.to], { ...t, url: './#daily', tag: 'daily' }, 'daily', 'daily');
  }
  return { sent };
}

async function notify(gameId, me) {
  if (!/^[0-9a-f-]{36}$/.test(String(gameId))) return { sent: 0 };
  const [g] = await db(`jg_async_games?id=eq.${gameId}&select=id,game,label,players,turn,status,version,summary,pushed,winners`);
  if (!g || !g.players.includes(me) || g.version <= g.pushed) return { sent: 0 };
  // claim this version, so the same move never notifies twice
  const claimed = await db(`jg_async_games?id=eq.${gameId}&pushed=lt.${g.version}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ pushed: g.version }) });
  if (!claimed?.length) return { sent: 0 };
  const to = await wanting(g.status === 'done' ? g.players.filter((p) => p !== me) : (g.turn && g.turn !== me ? [g.turn] : []), g.status === 'done' ? 'result' : 'turn');
  if (!to.length) return { sent: 0 };
  const keys = await getKeys();
  const subs = await db(`jg_push_subs?player_id=in.(${to.join(',')})&select=endpoint,player_id,p256dh,auth`);
  let sent = 0;
  for (const p of to) {
    const mine = subs.filter((s) => s.player_id === p);
    if (!mine.length) continue;
    const waiting = await db(`jg_async_games?status=eq.active&turn=eq.${p}&select=id`);
    const won = g.status === 'done' && (g.winners || []).includes(p);
    const payload = {
      title: g.label || 'James Games',
      body: g.status === 'done' ? `${g.summary || 'The game is over.'} ${won ? '🏆 You won!' : ''}`.trim() : `${g.summary ? g.summary + ' ' : ''}Your move!`,
      url: `${g.game}/?g=${g.id}`,
      tag: g.id,
      badge: waiting.length,
    };
    for (const s of mine) {
      try {
        const status = await sendPush(s, payload, keys, g.id.replace(/-/g, ''));
        if (status === 404 || status === 410) await db(`jg_push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
        else if (status < 300) {
          sent++;
          await db(`jg_push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'PATCH', body: JSON.stringify({ last_sent: new Date().toISOString() }) });
        } else console.warn('push refused', status, new URL(s.endpoint).host);
      } catch (e) { console.warn('push failed', e.message); }
    }
  }
  return { sent };
}

export async function handle(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === 'key') return json({ publicKey: (await getKeys()).publicKey });
    if (body.action === 'notify') {
      const me = await signedInUser(req);
      if (!me) return json({ error: 'Not signed in.' }, 401);
      return json(await notify(body.game, me));
    }
    if (body.action === 'resume') {
      const me = await signedInUser(req);
      if (!me) return json({ error: 'Not signed in.' }, 401);
      return json(await notifyResume(body.paused, me));
    }
    if (body.action === 'feedback') return json(await notifyFeedback(body.id));
    if (body.action === 'invite' || body.action === 'friend') {
      const me = await signedInUser(req);
      if (!me) return json({ error: 'Not signed in.' }, 401);
      return json(body.action === 'invite' ? await notifyInvites(body.ids, me) : await notifyFriend(body.to, me));
    }
    if (body.action === 'gift') {
      const me = await signedInUser(req);
      if (!me) return json({ error: 'Not signed in.' }, 401);
      return json(await notifyGift(body.id, me));
    }
    if (body.action === 'nights_due') return json(await nightsDue());
    if (body.action === 'trivia_due') return json(await triviaDue());
    if (body.action === 'async_due') return json(await asyncDue());
    if (body.action === 'extra_due') return json(await extraDue());
    if (['group', 'night', 'night_open', 'night_cancel'].includes(body.action)) {
      const me = await signedInUser(req);
      if (!me) return json({ error: 'Not signed in.' }, 401);
      if (body.action === 'group') return json(await notifyGroup(body.group, body.ids, me));
      if (body.action === 'night') return json(await notifyNight(body.id, me));
      if (body.action === 'night_open') return json(await notifyNightOpen(body.id, me));
      return json(await notifyNightCancel(body.id, me));
    }
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong.' }, 500);
  }
}

if (globalThis.Deno?.serve) globalThis.Deno.serve(handle);
