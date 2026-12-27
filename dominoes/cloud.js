// ☁️ Domino Rally's builds on the player's account (supabase/domino_rally.sql). The device's own copy (IndexedDB) always
// comes first: this only matches the two, so everything still works signed out or offline.
//   A build has owner: the account it belongs to (none until someone signs in). Builds of another account on a shared iPad
//   stay on the list there, but are never sent to this one.
export const squeeze = async (text) => {
  if (typeof CompressionStream === 'undefined') return 'js:' + text;
  const b = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return 'gz:' + btoa(s);
};
export const unsqueeze = async (d) => {
  if (d.startsWith('js:')) return d.slice(3);
  if (!d.startsWith('gz:')) throw new Error('unknown build');
  const s = atob(d.slice(3)), b = Uint8Array.from(s, (c) => c.charCodeAt(0));
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
};
const okThumb = (t) => (/^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/.test(t || '') ? t : '');
const isBuild = (text) => { try { return Array.isArray(JSON.parse(text).pieces); } catch (e) { return false; } };

export const NOW = '_now';   // the build being worked on
// call(fn, args) runs a database function; store is the device's builds; gone is a list of { id, owner, t } deleted here and not told yet.
export function makeCloud({ call, store, gone }) {
  const save = async (b) => call('domino_rally_save', { p_id: b.id, p_name: b.name || '', p_t: b.t, p_count: b.count || 0, p_thumb: okThumb(b.thumb), p_data: await squeeze(b.data) });
  const get = async (id) => {
    const r = await call('domino_rally_get', { p_id: id }); if (!r) return null;
    const data = await unsqueeze(r.data); if (!isBuild(data)) throw new Error('bad build');
    return { id: r.id, name: r.name, t: r.t, count: r.count, thumb: okThumb(r.thumb), data };
  };
  // Match My builds with account `me`. Gives back { changed: this device's list changed, failed: how many couldn't be saved, full, list }.
  async function sync(me) {
    const out = { changed: false, failed: 0, full: false };
    for (const g of gone.all()) if (g.owner === me) { await call('domino_rally_remove', { p_id: g.id, p_t: g.t }); gone.drop(g); }
    const theirs = out.list = await call('domino_rally_list', {}), mine = await store.all(), here = new Map(mine.map((b) => [b.id, b]));
    for (const r of theirs) {
      if (r.id === NOW) continue; const l = here.get(r.id);
      if (l && l.owner && l.owner !== me) continue;
      if (r.gone) { if (l && l.t <= r.t) { await store.del(l.id); here.delete(l.id); out.changed = true; } continue; }
      if (l && l.t >= r.t) continue;
      try { const b = await get(r.id); if (b) { await store.put({ ...b, owner: me }); here.set(b.id, { ...b, owner: me }); out.changed = true; } } catch (e) { console.warn('build', e); out.failed++; }
    }
    const at = new Map(theirs.map((r) => [r.id, r]));
    for (const l of here.values()) {
      if (l.owner && l.owner !== me) continue; const r = at.get(l.id);
      if (r && r.t >= l.t && l.owner === me) continue;
      try {
        if (!r || r.t < l.t) await save(l);
        const now = (await store.all()).find((b) => b.id === l.id); if (now && now.owner !== me) await store.put({ ...now, owner: me });
      } catch (e) { console.warn('build', e); out.failed++; if (/full/.test(e.message)) out.full = true; }
    }
    return out;
  }
  return { sync, save, get, remove: (id, t) => call('domino_rally_remove', { p_id: id, p_t: t }) };
}
