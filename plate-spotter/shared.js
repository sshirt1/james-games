// 👥 Trips shared with friends (supabase/plate_trips.sql). A shared trip has the same id for everyone, and is an ordinary trip in
// each person's own save, so it works without a signal. This merges it with the shared copy: when the page opens or comes back,
// a moment after a change, and every 15 seconds while a shared trip is on the screen. (Plain web requests, no live connection.)
import * as E from './engine.js';
import { accounts } from '../pinochle/js/cloudlogin.js';
const EVERY = 15000, SOON = 1500;
// save: the smallSave. watching(): is a shared trip on the screen? changed({ id: [states someone else just found], '!done': a trip someone finished }) after a merge. arrived(id, name): a friend shared a trip.
export function sharedTrips({ save, watching, changed, arrived, full }) {
  const known = {};   // { id: { v, trip, who, keep } } as the database last had it
  let me = null, line = Promise.resolve(), timer = 0, again = 0;
  const rpc = async (fn, args) => { const a = await accounts(); if (!a) throw new Error('This needs the internet.'); const { data, error } = await a.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  const live = (id) => { const t = save.data.trips[id]; return t && !t.x ? t : null; };
  const same = (a, b) => JSON.stringify(E.bare(a)) === JSON.stringify(E.bare(b));
  const mine = () => !!me && save.user()?.id === me;
  // one thing at a time, so a list that was asked for before a change can't undo it
  const queue = (f) => { const p = line.then(f); line = p.catch(() => {}); return p; };
  function blend(id, news) {   // the shared copy into ours
    const t = live(id), k = known[id]; if (!t || same(t, k.trip)) return false;
    const had = E.found(t), o = E.join(t, k.trip); if (JSON.stringify(o) === JSON.stringify(t)) return false;
    if (o.d && !t.d) news['!done'] = id;
    save.data.trips[id] = o; news[id] = [...(news[id] || []), ...E.found(o).filter((x) => !had.includes(x))]; return true;
  }
  async function send(id, news) {
    let dirty = false;
    for (let i = 0; i < 6 && mine() && live(id) && !same(live(id), known[id].trip); i++) {
      const trip = E.bare(live(id)), r = await rpc('plate_trip_save', { p_id: id, p_v: known[id].v, p_trip: trip });
      if (!mine()) return dirty; known[id].v = r.v; known[id].trip = r.trip ? E.cleanTrip(r.trip) || known[id].trip : trip; if (r.trip) dirty = blend(id, news) || dirty;
    }
    return dirty;
  }
  async function run() {
    if (!mine()) return; const news = {}, came = []; let dirty = false, over = false;
    const list = await rpc('plate_trip_list', { p_known: Object.fromEntries(Object.entries(known).map(([k, x]) => [k, x.v])) }); if (!mine()) return;
    const here = new Set(list.map((r) => r.id));
    for (const k of Object.keys(known)) if (!here.has(k)) delete known[k];
    for (const [k, t] of E.trips(save.data)) if (t.s > 0 && !here.has(k)) { t.s = -Math.max(E.now(), t.s + 1); dirty = true; }   // left on another device, or taken out: our copy stays
    for (const r of list) {
      if (!mine()) return; const trip = r.trip ? E.cleanTrip(r.trip) : known[r.id]?.trip; if (!trip || trip.x) continue;
      known[r.id] = { v: r.v, trip, who: r.who, keep: r.keep }; const old = save.data.trips[r.id];
      if (old?.x && r.at <= old.x) { await rpc('plate_trip_leave', { p_id: r.id }); delete known[r.id]; continue; }   // thrown away here
      if (!old || old.x) { if (E.trips(save.data).length >= E.MAX_TRIPS) { over = true; continue; } save.data.trips[r.id] = { ...structuredClone(trip), s: r.at }; came.push(r.id); dirty = true; continue; }
      if (!(old.s > 0)) { old.s = Math.max(r.at, Math.abs(old.s || 0) + 1); dirty = true; }
      dirty = blend(r.id, news) || dirty; dirty = await send(r.id, news) || dirty;
    }
    if (!mine()) return; if (dirty) save.put(); changed(news); for (const k of came) if (live(k)) arrived(k, known[k]?.who[0]?.name); if (over) full();
  }
  const go = () => { clearTimeout(timer); return queue(run).catch((e) => console.warn('shared trips', e)); };
  setInterval(() => { if (!document.hidden && mine() && watching()) go(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mine() && Date.now() - again > 3000) { again = Date.now(); go(); } });
  addEventListener('online', () => { if (mine()) go(); });
  return {
    go,
    // the save has caught up with the account that's signed in (called after every save; only a new account matters)
    ready() { const u = save.user()?.id || null; if (u === me) return; me = u; for (const k of Object.keys(known)) delete known[k]; if (me) go(); },
    soon() { if (mine()) { clearTimeout(timer); timer = setTimeout(go, SOON); } },
    who: (id) => known[id]?.who || [], keeper: (id) => !known[id] || known[id].keep, has: (id) => !!known[id],
    // → the ids that were added
    share: (id, to) => queue(async () => {
      const t = live(id), added = await rpc('plate_trip_share', { p_id: id, p_trip: E.bare(t), p_to: to }), now = live(id);
      if (now && !(now.s > 0)) { now.s = Math.max(E.now(), Math.abs(now.s || 0) + 1); now.i = E.ids(now); save.put(); } return added;
    }).then(async (added) => { await go(); return added; }),
    leave: (id) => queue(async () => { await rpc('plate_trip_leave', { p_id: id }); delete known[id]; const t = live(id); if (t) { t.s = -Math.max(E.now(), Math.abs(t.s || 0) + 1); save.put(); } }),
    remove: (id, who) => queue(() => rpc('plate_trip_leave', { p_id: id, p_who: who })).then(go),
  };
}
