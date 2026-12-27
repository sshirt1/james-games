// node dominoes/test/cloud.test.mjs : builds on two devices and two accounts, with a pretend database
import assert from 'node:assert'; import { makeCloud, squeeze, unsqueeze } from '../cloud.js';
const db = new Map(); let me = 'A', down = false;
const call = async (fn, p) => {
  if (down) throw new Error('offline'); const k = `${me}/${p.p_id}`, r = db.get(k);
  if (fn === 'domino_rally_list') return [...db].filter(([x]) => x.startsWith(me + '/')).map(([, v]) => ({ id: v.id, name: v.name, t: v.t, count: v.count, gone: v.gone }));
  if (fn === 'domino_rally_get') return r && !r.gone ? { ...r } : null;
  if (fn === 'domino_rally_save') { if (r && r.t > p.p_t) return false; db.set(k, { id: p.p_id, name: p.p_name, t: p.p_t, count: p.p_count, thumb: p.p_thumb, data: p.p_data, gone: false }); return true; }
  if (r && !r.gone && r.t <= p.p_t) db.set(k, { ...r, gone: true, t: p.p_t, data: '' }); return null;
};
const device = () => {
  const m = new Map(); let g = [];
  const store = { all: async () => [...m.values()].map((b) => ({ ...b })), put: async (b) => { m.set(b.id, b); }, del: async (id) => { m.delete(id); } };
  const gone = { all: () => [...g], add: (x) => g.push(x), drop: (x) => { g = g.filter((y) => y.id !== x.id); } };
  return { m, gone, c: makeCloud({ call, store, gone }) };
};
const data = (n) => JSON.stringify({ v: 1, pieces: Array.from({ length: n }, (_, i) => ({ id: i, type: 'domino', x: i * 1.123456789, y: 0, z: 0 })) });
const text = data(3000), z = await squeeze(text); assert.equal(await unsqueeze(z), text); assert(z.length < text.length / 4); assert.equal(await unsqueeze('js:' + text), text);
const ipad = device(), phone = device(), b = (id, t, n = 3) => ({ id, name: id, t, count: n, thumb: '', data: data(n) });
ipad.m.set('b1', b('b1', 10)); ipad.m.set('b2', b('b2', 20));
await ipad.c.sync('A'); assert.equal(ipad.m.get('b1').owner, 'A', 'builds from before join the account');
assert((await phone.c.sync('A')).changed); assert.deepEqual([...phone.m.keys()].sort(), ['b1', 'b2']); assert.equal(phone.m.get('b1').data, data(3));
phone.m.set('b1', { ...b('b1', 30, 7), owner: 'A' }); await phone.c.sync('A'); await ipad.c.sync('A'); assert.equal(ipad.m.get('b1').count, 7, 'a change goes across');
down = true; ipad.m.delete('b2'); ipad.gone.add({ id: 'b2', owner: 'A', t: 40 }); await assert.rejects(ipad.c.sync('A')); down = false;
await ipad.c.sync('A'); assert(!ipad.m.has('b2')); await phone.c.sync('A'); assert(!phone.m.has('b2'), 'deleted offline, gone everywhere');
me = 'B'; await ipad.c.sync('B'); assert(ipad.m.has('b1') && ![...db.keys()].some((k) => k.startsWith('B/')), 'a sibling signing in leaves A\'s builds alone');
console.log('OK');
