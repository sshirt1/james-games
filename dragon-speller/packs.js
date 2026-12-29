// 🔗 Sharing spelling lists with a link (supabase/spelling_packs.sql). The save only holds each link's code and name
// (d.packs): what's in it comes from the database each time the game opens, with a copy on this device for offline.
//   mine: { n, own: 1, l: [my list ids], d: 1 when a change still has to be sent }    someone else's: { n }
import { accounts } from '../pinochle/js/cloudlogin.js';
import { cleanPack, packLists } from './engine.js';
const KEY = 'dragonSpeller.packs';   // code → { n, l }
const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const keep = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* storage full or private mode */ } };
let copy = all();
export const packOf = (code) => { const p = copy[code]; return p && cleanPack(p); };
export const forget = (code) => { delete copy[code]; keep(copy); };
async function rpc(fn, args) { const a = await accounts(); if (!a) throw new Error('Check your internet and try again.'); const { data, error } = await a.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
// what's behind a link now: { n, l }, or null when it isn't shared any more
export async function load(code) { const p = cleanPack(await rpc('dragon_pack_open', { p_code: code })); if (p) { copy[code] = p; keep(copy); } return p; }
export const send = (d, code, name, ids) => rpc('dragon_pack_save', { p_code: code, p_name: name, p_lists: packLists(d, ids) });
export const stop = (code) => rpc('dragon_pack_stop', { p_code: code });
export const linkFor = (code) => new URL(`./?lists=${code}`, location.href.split(/[?#]/)[0]).href;
