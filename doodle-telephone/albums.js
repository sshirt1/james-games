// 📚 Finished games ("albums"): every chain with its drawings, kept 30 days so people can look back and save them.
//   On this device (IndexedDB): always, for everyone, with or without an account. It doesn't need the host or the
//     internet, so nothing is lost when the host leaves.
//   In Supabase (supabase/doodle_albums.sql): one shared copy per game, for the signed-in players who were in it, so it
//     shows in their 👤 Profile on any device. A player can make a 🔗 share link to it (?shared=<secret>), which anyone
//     can open without an account.
import { COLORS, cleanStrokes } from './pad.js';

export const KEEP_DAYS = 30;
const KEEP_MAX = 20, DB = 'doodleTelephone', STORE = 'albums';

const BR = ['pen', 'marker', 'crayon', 'spray', 'fancy', 'rainbow'];   // never reorder: saved albums hold the numbers


// An album: { id, at, me (my seat or null), players: [{ name, u }], chains: [{ owner, pages, res }], pics: { '<c>.<j>': strokes } }
export function albumOf(V, pics, me) {
  const ids = V.chains.flatMap((ch) => ch.pages.map((pg) => pg.pic).filter(Boolean));
  return {
    id: V.id, at: Date.now(), me,
    players: V.players.map((p) => ({ name: p.name, u: p.userId || null })),
    chains: V.chains.map((ch) => ({ owner: ch.owner, res: ch.res ? { match: ch.res.match, favs: ch.res.favs, perfect: !!ch.res.perfect, home: !!ch.res.home } : null,
      pages: ch.pages.map(({ kind, seat, text, skip, pic }) => ({ kind, seat, text, skip, pic })) })),
    pics: Object.fromEntries(ids.filter((id) => pics[id]).map((id) => [id, pics[id]])),
  };
}
export const isWhole = (a) => a.chains.every((ch) => ch.pages.every((pg) => !pg.pic || a.pics[pg.pic]));

// ---------------------------------------------------------------- small enough to keep
// Points are saved as steps from the one before, and anything wiped by 🗑️ is left out: about half the size.
const packStroke = (s, wiped) => {
  if (s.fill != null) return `f,${COLORS.indexOf(s.c)},${s.fill < 0 ? -1 : s.fill - wiped}`;   // 🪣
  const p = s.p, d = p.map((n, i) => (i < 2 ? n : n - p[i - 2]));
  return `${COLORS.indexOf(s.c)},${s.w},${BR.indexOf(s.b || 'pen')},${s.f ? 1 : 0},${d.join(',')}`;
};
function unpackStroke(t) {
  if (String(t).startsWith('f,')) { const [, c, i] = t.split(',').map(Number); return { fill: i, c: COLORS[c] }; }
  const [c, w, b, f, ...d] = String(t).split(',').map(Number);
  for (let i = 2; i < d.length; i++) d[i] += d[i - 2];
  return { c: COLORS[c], w, ...(b > 0 ? { b: BR[b] } : {}), ...(f ? { f: 1 } : {}), p: d };
}
export function pack(a) {
  const pics = {};
  for (const [id, strokes] of Object.entries(a.pics)) {
    const wiped = strokes.findLastIndex ? strokes.findLastIndex((s) => s.clear) : strokes.map((s) => !!s.clear).lastIndexOf(true);
    pics[id] = strokes.slice(wiped + 1).map((s) => packStroke(s, wiped + 1));
  }
  return JSON.stringify({ v: 1, players: a.players, chains: a.chains, pics });
}
// Checks everything: a saved copy came from another player's device.
export function unpack(text, { id, at, me = null }) {
  const x = JSON.parse(text), str = (t, n) => (t == null ? null : String(t).slice(0, n)), int = (n) => Math.max(0, Math.min(99, Math.trunc(Number(n)) || 0));
  const nums = (o, f) => Object.fromEntries(Object.entries(o || {}).slice(0, 40).map(([k, v]) => [int(k), f(v)]));
  if (x.v !== 1) throw new Error('unknown album');
  const pics = {};
  for (const [k, list] of Object.entries(x.pics || {}).slice(0, 200)) if (/^\d+\.\d+$/.test(k) && Array.isArray(list)) pics[k] = cleanStrokes(list.map(unpackStroke));
  return {
    id, at, me, pics,
    players: x.players.slice(0, 40).map((p) => ({ name: str(p.name, 24) || '?', u: str(p.u, 40) })),
    chains: x.chains.slice(0, 20).map((ch) => ({
      owner: int(ch.owner), res: ch.res ? { match: nums(ch.res.match, Boolean), favs: nums(ch.res.favs, int), perfect: !!ch.res.perfect, home: !!ch.res.home } : null,
      pages: ch.pages.slice(0, 20).map((pg) => ({ kind: ['word', 'draw', 'guess'].includes(pg.kind) ? pg.kind : 'guess', seat: int(pg.seat), text: str(pg.text, 60), skip: !!pg.skip, pic: /^\d+\.\d+$/.test(pg.pic) ? pg.pic : null })),
    })),
  };
}

// ---------------------------------------------------------------- on this device
let opening = null;
function open() {
  return (opening = opening || new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  }));
}
async function run(mode, f) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), r = f(t.objectStore(STORE));
    t.oncomplete = () => resolve(r?.result); t.onerror = t.onabort = () => reject(t.error);
  });
}
const fresh = (r) => Date.now() - r.at < KEEP_DAYS * 864e5;
export async function keepHere(a) {
  await run('readwrite', (s) => s.put({ id: a.id, at: a.at, me: a.me, names: a.players.map((p) => p.name), whole: isWhole(a), data: pack(a) }));
  const old = (await run('readonly', (s) => s.getAll())).sort((x, y) => y.at - x.at).filter((r, i) => i >= KEEP_MAX || !fresh(r));
  if (old.length) await run('readwrite', (s) => { old.forEach((r) => s.delete(r.id)); });
}
export async function listHere() {
  try { return (await run('readonly', (s) => s.getAll())).filter(fresh).map(({ id, at, names }) => ({ id, at, names })); } catch (e) { return []; }
}
async function getHere(id) {
  try { const r = await run('readonly', (s) => s.get(id)); return r && fresh(r) ? { album: unpack(r.data, r), whole: r.whole } : null; } catch (e) { return null; }
}

// ---------------------------------------------------------------- on people's accounts
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
// Save the game's one shared copy, unless another player's device did already. wait: a head start for the others.
export async function keepOnline(sb, a, wait = 0) {
  if (!isWhole(a)) return false;
  await nap(wait);
  for (let i = 0; i < 6; i++) {
    const { data, error } = await sb.rpc('doodle_album_save', { p_game: a.id, p_data: null });
    if (error) return false;
    if (data === 'have') return true;
    if (data === 'need') {
      const r = await sb.rpc('doodle_album_save', { p_game: a.id, p_data: pack(a) });
      return !r.error && r.data === 'have';
    }
    await nap(3000);   // 'wait': the game's result isn't saved yet
  }
  return false;
}
export async function listOnline(sb) {
  const { data, error } = await sb.rpc('doodle_albums');
  return error ? [] : (data || []).map((x) => ({ id: x.id, at: Date.parse(x.at), names: x.names || [] }));
}
// One album: from this device, or from the account (userId: whose drawings are "mine").
export async function getAlbum(id, sb, userId) {
  const here = await getHere(id);
  if (here?.whole || !sb || !userId) return here?.album || null;
  const { data } = await sb.rpc('doodle_album', { p_game: id });
  if (!data?.data) return here?.album || null;
  const a = unpack(data.data, { id, at: Date.parse(data.at) }), k = a.players.findIndex((p) => p.u === userId);
  a.me = k < 0 ? null : k;
  return a;
}

// ---------------------------------------------------------------- 🔗 share links
// The secret for a link to this game (its drawings are saved online first, if they aren't yet).
export async function shareKey(sb, a) {
  const ask = async () => { const { data, error } = await sb.rpc('doodle_album_share', { p_game: a.id }); if (error) throw error; return data || ''; };
  return (await ask()) || ((await keepOnline(sb, a)) ? ask() : '');
}
// The game behind a link: an album, or null when there's none (any more). Throws when offline.
export async function getShared(key, sb) {
  if (!/^[0-9a-f]{32}$/.test(key)) return null;
  const { data, error } = await sb.rpc('doodle_album_shared', { p_key: key });
  if (error) throw error;
  return data?.data ? unpack(data.data, { id: `shared-${key}`, at: Date.parse(data.at) }) : null;
}
