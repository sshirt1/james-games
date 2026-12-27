// Getting back into a room after a phone was asleep (relay.js, rooms.js). Run: node pinochle/test/sleep.test.mjs
// Uses a pretend clock and a pretend Supabase. sleep(ms) is a phone in a pocket: no timer runs and no message arrives,
// then everything that was due goes off at once.
import assert from 'node:assert';

let now = 1e12, ids = 0;
const timers = new Map();
Date.now = () => now;
globalThis.setTimeout = (f, ms = 0) => { timers.set(++ids, { f, at: now + ms }); return ids; };
globalThis.setInterval = (f, ms) => { timers.set(++ids, { f, at: now + ms, every: ms }); return ids; };
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
async function fire() {
  for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
    if (t.at > now || !timers.has(id)) continue;
    if (t.every) t.at = now + t.every; else timers.delete(id);
    t.f(); await settle();
  }
}
async function run(ms) { for (const end = now + ms; now < end;) { now += 100; await fire(); } }
async function sleep(ms) { now += ms; await fire(); }

// Supabase: the channels of everyone, in one list. `up` false: nobody answers (the host is away).
let up = true, listed = 'doodle-telephone';
const channels = new Set();
const send = (topic, event, payload) => { for (const c of [...channels]) if (c.topic === topic && c.on_[event]) setTimeout(() => { if (up) c.on_[event].forEach((f) => f({ payload })); }, 50); };
const sb = {
  channel: (topic) => { const c = { topic, on_: {}, state: '', on(k, { event }, f) { (c.on_[event] ||= []).push(f); return c; },
    subscribe(f) { channels.add(c); c.state = 'joined'; setTimeout(() => f('SUBSCRIBED'), 50); return c; },
    send(m) { send(topic, m.event, m.payload); return Promise.resolve(); }, async httpSend(e, p) { send(topic, e, p); } }; return c; },
  removeChannel: async (c) => { channels.delete(c); },
  rpc: async (fn) => ({ data: fn === 'jg_room_find' ? { game: listed } : true }),
};
const store = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const root = new URL('../../', import.meta.url).pathname;
const steps = [], reports = [];
globalThis.window = globalThis;
globalThis.fetch = async () => ({ ok: true });   // never talk to the real site
Object.assign(globalThis, { supabase: { createClient: () => sb }, addEventListener() {}, removeEventListener() {}, localStorage: store(), sessionStorage: store(),
  location: { pathname: `${root}doodle-telephone/`, search: '?direct=0' }, document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
  jgErr: { crumb: (t) => steps.push(t), report: (k, m, i) => reports.push(i.why) } });
const { makeRooms } = await import('../js/rooms.js');
const { NetClient, createPeer } = makeRooms('doodletel-');
const H = (await import('../js/rooms.js?host')).makeRooms('doodletel-');   // the host's device has its own copy

const wait = async (p, ms = 30000) => { let r; p.then((v) => { r = { v }; }, (e) => { r = { e }; }); for (let i = 0; i < ms && !r; i += 100) await run(100); assert(r, 'still waiting'); if (r.e) throw r.e; return r.v; };
const host = async (code) => new H.NetHost(await wait(H.createPeer(H.hostPeerId(code))), code, { onJoin: () => ({ seat: 1 }), onMessage() {}, onLeave() {} });
const guest = async (code) => new NetClient(await wait(createPeer()), code, { name: 'A', token: 't', onMessage() {}, onClose() {} });
let checks = 0;
const test = async (name, f) => { steps.length = reports.length = 0; up = true; document.visibilityState = 'visible'; await f(); checks++; console.log('ok', name); };

await test('asleep in the middle of getting back in: it goes on waiting, and gets in', async () => {
  await host('AAAAA');
  await wait((await guest('AAAAA')).connect());
  up = false;
  const p = (await guest('AAAAA')).connect(); p.catch(() => {});
  await run(3000); await sleep(610000);
  up = true;
  await wait(p);
  assert(!steps.some((t) => /no answer|couldn't/.test(t)), steps.join('\n')); assert.equal(reports.length, 0);
});
await test('getting back in while the host is away: only the third failed try is reported', async () => {
  await host('BBBBB');
  await wait((await guest('BBBBB')).connect());
  up = false;
  for (const n of [0, 0, 1]) { await assert.rejects(wait((await guest('BBBBB')).connect()), { type: 'peer-unavailable' }); await settle(); assert.equal(reports.length, n); }
  assert.match(reports[0], /getting back in, 3 tries/);
});
await test('a page in the background reports nothing', async () => {
  up = false; document.visibilityState = 'hidden';
  await assert.rejects(wait((await guest('CCCCC')).connect())); await settle(); assert.equal(reports.length, 0);
});
await test('someone new who can’t get into an open room is still reported at once, within about 17 seconds', async () => {
  up = false; const t = now;
  await assert.rejects(wait((await guest('DDDDD')).connect())); await settle();
  assert.equal(reports.length, 1); assert(now - t < 18000, String(now - t));
  listed = ''; await assert.rejects(wait((await guest('EEEEE')).connect())); await settle(); assert.equal(reports.length, 1);   // a wrong code isn't
});
await test('a room that has closed isn’t reported as a problem, and the player is told', async () => {
  listed = 'doodle-telephone'; await host('FFFFF');
  await wait((await guest('FFFFF')).connect());
  up = false; listed = '';
  for (let i = 0; i < 3; i++) { await assert.rejects(wait((await guest('FFFFF')).connect())); await settle(); }
  assert.equal(reports.length, 0); assert(steps.includes('FFFFF has closed'), steps.join('\n'));
});
console.log(`${checks} checks passed.`);
process.exit(0);
