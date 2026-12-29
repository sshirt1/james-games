// 🎨 The gallery: kept on this device (so it works offline and without an account) and, signed in, on the account
// (supabase/color_corner.sql). A picture here: { id, pic, t: last changed, owner: account id or null, dirty: not sent yet,
// code: its link, sent, hearts }. The newest version of a picture wins.
import { accounts, openSignIn } from '../pinochle/js/cloudlogin.js';
import { clean } from './engine.js';
import { okPage } from './pages.js';
import { okPaint } from './paints.js';
export const cleaned = (pic) => clean(pic, okPage, okPaint);
const open = () => new Promise((yes, no) => { const q = indexedDB.open('colorCorner', 1); q.onupgradeneeded = () => q.result.createObjectStore('pics', { keyPath: 'id' }); q.onsuccess = () => yes(q.result); q.onerror = () => no(q.error); });
let db = null;
const disk = async (mode, f) => { try { db ||= await open(); return await new Promise((yes, no) => { const t = db.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => yes(q?.result); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { console.warn('gallery', e); return null; } };   // private mode: it lives until the page closes
const all = new Map(); let acct = null, timer = 0, busy = null, again = false, tell = () => {};
const uid = () => acct?.account.user?.id || null;
const net = async (fn, args) => { const a = acct || (acct = await accounts()); if (!a) throw new Error('Check your internet and try again.'); const { data, error } = await a.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
const put = (x) => { all.set(x.id, x); return disk('readwrite', (s) => s.put(x)); };
const drop = (id) => { all.delete(id); return disk('readwrite', (s) => s.delete(id)); };
export const user = () => acct?.account.user || null;
export const inbox = [];
export const mine = () => [...all.values()].filter((x) => !x.dead && (x.owner === uid() || !x.owner)).sort((a, b) => b.t - a.t);
export const get = (id) => all.get(id);
export function keep(id, pic) { const was = all.get(id), x = { ...(was || { id }), pic: structuredClone(pic), t: Date.now(), owner: was?.owner || uid(), dirty: 1 }; put(x); clearTimeout(timer); timer = setTimeout(sync, 4000); return x; }
export async function remove(id) { const x = all.get(id); if (!x) return; if (x.owner) { await put({ id, dead: 1, owner: x.owner, t: x.t }); sync(); } else await drop(id); }   // dead: still has to come off the account
export function sync() {
  if (busy) { again = true; return busy; } clearTimeout(timer);
  busy = run().catch((e) => { console.warn('gallery', e); if (uid()) timer = setTimeout(sync, 60000); return false; }).finally(() => { busy = null; if (again) { again = false; sync(); } else tell(); }); return busy;
}
async function run() {
  const me = uid(); if (!me) return false;
  for (const x of [...all.values()]) if (!x.owner && !x.dead) await put({ ...x, owner: me, dirty: 1 });   // made before signing in
  for (const x of [...all.values()]) if (x.dead && x.owner === me) { await net('color_corner_delete', { p_id: x.id }); await drop(x.id); }
  let full = null;
  for (const x of [...all.values()]) if (x.dirty && x.owner === me && !x.dead) {
    try { await net('color_corner_save', { p_id: x.id, p_data: x.pic, p_t: x.t }); if (all.get(x.id)?.t === x.t) await put({ ...all.get(x.id), dirty: 0 }); } catch (e) { if (!/gallery full/.test(e.message)) throw e; full = e; }
  }
  const list = await net('color_corner_list'), there = new Set(list.map((x) => x.id)), want = [];
  for (const x of [...all.values()]) if (x.owner === me && !x.dirty && !x.dead && !there.has(x.id)) await drop(x.id);   // taken down on another device
  for (const r of list) { const x = all.get(r.id); if (x?.dead) continue; if (!x || (!x.dirty && r.t > x.t)) want.push(r); else if (x.code !== r.code || x.sent !== r.sent || String(x.hearts) !== String(r.hearts)) await put({ ...x, code: r.code, sent: r.sent, hearts: r.hearts }); }
  for (let i = 0; i < want.length; i += 10) { const got = await net('color_corner_get', { p_ids: want.slice(i, i + 10).map((r) => r.id) }); if (uid() !== me) return false; for (const r of want.slice(i, i + 10)) { const pic = cleaned(got[r.id]); if (pic && !all.get(r.id)?.dirty) await put({ ...r, pic, owner: me, dirty: 0 }); } tell(); }
  const got = await net('color_corner_inbox'), had = new Map(inbox.map((x) => [x.id, x])); inbox.splice(0, inbox.length, ...got.map((x) => ({ ...x, pic: had.get(x.id)?.at === x.at ? had.get(x.id).pic : undefined })));
  return !full;
}
export async function sentPics() { const want = inbox.filter((x) => x.pic === undefined); for (let i = 0; i < want.length; i += 10) { const part = want.slice(i, i + 10), got = await net('color_corner_view', { p_ids: part.map((x) => x.id) }); for (const x of part) x.pic = cleaned(got[x.id]); } }
export const mark = (id, what) => net('color_corner_mark', { p_id: id, p_what: what });
// Make sure the account has this version before it's shared.
async function ready(id) { for (let i = 0; i < 3 && all.get(id)?.dirty; i++) await sync(); if (all.get(id)?.dirty) throw new Error(mine().length > 40 ? 'Your gallery is full. Take a picture down first.' : 'Check your internet and try again.'); }
export async function link(id, on) { if (on) await ready(id); const code = await net('color_corner_link', { p_id: id, p_on: on }); await put({ ...all.get(id), code }); return code; }
export async function send(id, to) { await ready(id); const n = await net('color_corner_send', { p_id: id, p_to: to }); sync(); return n; }
export const fromLink = async (code) => cleaned(await net('color_corner_open', { p_code: code }));
export async function signIn(why) { const ok = await openSignIn(why); acct = await accounts(); if (ok) await sync(); return ok; }
export async function start(changed) {
  tell = changed; for (const x of (await disk('readonly', (s) => s.getAll())) || []) { if (x.dead) { all.set(x.id, x); continue; } const pic = cleaned(x.pic); if (pic) all.set(x.id, { ...x, pic }); } tell();
  acct = await accounts(); tell(); if (uid()) await sync();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && uid() && [...all.values()].some((x) => x.dirty || x.dead)) sync(); });
