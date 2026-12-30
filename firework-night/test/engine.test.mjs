// node firework-night/test/engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../engine.js';
const sh = E.readyMade(5), s = E.encode(sh), d = E.decode(s);
assert.equal(d.sc, sh.sc); assert.equal(d.ev.length, sh.ev.length); assert.equal(E.encode(d), s);
d.ev.forEach((e, i) => { assert.ok(Math.abs(e[0] - sh.ev.slice().sort((a, b) => a[0] - b[0])[i][0]) <= 20); assert.ok(E.kindOk(e[3])); });
for (const bad of ['', 'a', 'aA', 'aAabc', 'cAAAAAAA', 'bAAAA', 'aAAAAA79', 'aAAAAA_e', null, 'a_AAAAAA', 'aA' + 'AAAAAA'.repeat(301), 'aAAAAAA_']) assert.equal(E.decode(bad), null, String(bad));
assert.equal(E.encode({ sc: 1, ev: Array(900).fill([0, .5, .5, 0, 0, 1]) }).length, 2 + 300 * 6);
assert.deepEqual(E.finale(.5, .5, 9), E.finale(.5, .5, 9)); const f = E.finale(.5, .5, 9); assert.ok(f.length > 90 && f.length < 200); assert.ok(f.every((e) => e[0] < E.FINALE_MS && e[3] !== E.K.finale));
{ const e = E.decode(E.encode({ sc: 0, ev: [[0, .31, .77, E.K.finale, 9, 2]] })).ev[0]; assert.deepEqual(E.finale(e[1], e[2], 9), E.finale(.31, .77, 9)); }   // the same after going through a link
assert.equal(E.nameOf(E.letterKind('q')), 'Q'); assert.equal(E.letterKind('?'), 63); assert.equal(E.letterKind('é'), -1); assert.ok(E.KINDS.filter((k, i) => k && i < E.M0).length <= E.L0); assert.ok(E.KINDS.length <= E.M0 + 64);
for (const k of [...E.KINDS.keys()].filter((i) => E.KINDS[i] && !E.isWord(i))) for (const c of [0, 9]) { const e = E.decode(E.encode({ sc: 3, ev: [[0, .5, .5, k, c, 2]] })); assert.deepEqual(e.ev[0].slice(3), [k, c, 2], E.KINDS[k][0]); }
for (const k of E.FINALES) for (const [x, y, c] of [[.1, .2, 9], [.9, .6, 3]]) { const q = E.finale(x, y, c, k), go = E.decode(E.encode({ sc: 0, ev: [[0, x, y, k, c, 2]] })).ev[0]; assert.deepEqual(q, E.finale(go[1], go[2], c, k)); const mega = k === E.K.fMega; assert.ok(mega ? q.length > 250 && q.length < 500 : q.length > 90 && q.length < 200, `${E.nameOf(k)} ${q.length}`); assert.ok(q.every((e) => e[0] >= 0 && e[0] < E.finaleMs(k) - 2500 && e[1] >= 0 && e[1] <= 1 && e[2] >= 0 && e[2] <= 1 && E.KINDS[e[3]] && !E.isFinale(e[3]) && E.COLORS[e[4]] && e[5] >= 0 && e[5] <= 2), E.nameOf(k)); console.log(' ', E.nameOf(k), q.length, Math.max(...q.map((e) => e[0]))); }
assert.deepEqual([E.K.finale, E.K.flag, E.L0, E.SCENES[2][0], E.K.fCandy, E.K.atom, E.K.fMega, E.SCENES[10][0], E.SCENES[11][0]], [20, 22, 26, 'fair', 99, 100, 119, 'sydney', 'ballpark']);
assert.ok(E.lengthOf([[0, .5, .5, E.K.fMega, 9, 1]]) > 20000);   // saved shows hold these numbers
assert.equal(new Set(E.GROUPS.flatMap(([, l]) => l)).size, E.KINDS.filter(Boolean).length - E.FINALES.length - 2);   // all but the finales, 🔗 finales in a row and 🔤 words
// 🔤 words: they go through a link and a save, a show without words still makes the same 'a' link, and the filter keeps words out of shared shows
{ const W = E.K.word, sh = { sc: 12, ev: [[0, .5, .3, W, 9, 1, 'Happy birthday, Mia!'], [400, .2, .2, 0, 1, 1], [900, .7, .4, W, 3, 0, 'go cubs go']] }, s2 = E.encode(sh), d2 = E.decode(s2);
  assert.equal(s2[0], 'b'); assert.deepEqual(d2.ev.filter((e) => E.isWord(e[3])).map((e) => e[6]), ['HAPPY BIRTHDAY MIA!', 'GO CUBS GO']); assert.equal(E.encode(d2), s2); assert.equal(E.encode({ sc: 0, ev: [[0, .5, .5, 0, 1, 1]] })[0], 'a');
  assert.equal(E.wordText('  Olé   olé #1 '), 'OLE OLE 1'); assert.equal(E.wordText('x'.repeat(40)).length, E.WORD_MAX); assert.deepEqual(E.wordLines('HAPPY BIRTHDAY MIA'), ['HAPPY', 'BIRTHDAY MIA']); assert.deepEqual(E.wordLines('HELLO'), ['HELLO']);
  for (const w of ['hello', 'grape', 'peacock', 'dickens', 'class', 'shell', 'go team', 'I love you']) assert.ok(E.wordOk(w), w);
  for (const w of ['', '???', 'hell', 'sh1t', 'shut up', 'you suck ass']) assert.ok(!E.wordOk(w), w);
  assert.equal(E.decode(s2.slice(0, -3)), null);   // a word cut short
  const sw = E.encode({ sc: 0, ev: [[0, .5, .5, W, 1, 1, 'NICE']] }), ok = E.decode(sw); assert.equal(ok.ev[0][6], 'NICE');
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', hack = sw.slice(0, 8) + 'E' + [...'HELL'].map((c) => A[E.WORD_CH.indexOf(c)]).join(''); assert.deepEqual(E.decode(hack).ev, []);   // a hand-made link with a word that isn't allowed loses that word
  assert.equal(E.clean({ ev: [[0, .5, .5, W, 1, 1, 'hell']] }).ev.length, 0); assert.ok(E.lengthOf(d2.ev) >= 900 + 6500); }
for (const [k, f] of Object.entries(E.PICTURES)) { const p = f(); assert.ok(p.length > 40 && p.length < 180, k); assert.ok(p.every(([x, y]) => Math.abs(x) <= 1.4 && Math.abs(y) <= 1.4), k); }
const A = E.merge({ shows: { aaaa: { n: 1, s, t: 5 } } }, { shows: { aaaa: { x: 9 }, bbbb: { n: 2, s, t: 6 }, cccc: { n: 3, s: 'junk' } } }); assert.deepEqual(E.list(A).map(([k]) => k), ['bbbb']);
assert.ok(12 * (2 + 1800) + 60 * 30 < 60000);
// 🧩 the show builder: every group makes good fireworks, steps follow each other, Together starts with the one before, and the result is an ordinary show
for (const [id] of E.COMBOS) for (const c of [-1, 0, 9]) { const e = E.stepEvents({ g: id, c }); assert.ok(e.length >= 3 && e.every((x) => E.kindOk(x[3]) && x[4] >= 0 && x[4] < E.COLORS.length && x[1] >= 0 && x[1] <= 1), id); }
{ const st = [{ g: 'open' }, { g: 'hearts', gap: 1 }, { g: 'faces', gap: 0 }, { g: 'word', w: 'Hi Mom', gap: 3 }, { g: 'word', w: 'hell' }, { g: 'one', k: E.K.palm }, { g: 'fin', k: E.K.fMega }], b = E.buildShow(st, 11);
  assert.equal(b.starts.length, st.length); assert.ok(b.starts[1] > b.starts[0] + 1500 && b.starts[2] === b.starts[1] && b.starts[3] > b.starts[2] + 3000, String(b.starts));
  assert.equal(b.show.sc, 11); assert.ok(b.show.ev.some((e) => e[6] === 'HI MOM') && !b.show.ev.some((e) => e[6] === 'HELL')); assert.equal(E.encode(E.decode(E.encode(b.show))), E.encode(b.show));
  for (let i = 0; i < 30; i++) { const s3 = E.suggestShow(E.rng(i)), b3 = E.buildShow(s3); assert.ok(b3.count > 15 && b3.count < E.MAX && E.lengthOf(b3.show.ev) < E.MAX_MS, String(b3.count)); const gs = s3.filter((x) => x.g !== 'fin'); for (let j = 2; j < gs.length; j++) assert.ok(gs[j].g !== gs[j - 1].g && gs[j].g !== gs[j - 2].g); assert.ok(s3.slice(-2).every((x) => x.g === 'fin') && E.chained(s3, s3.length - 1)); assert.equal(b3.show.ev.at(-1)[3], E.K.fChain); } }
// 🔗 finales in a row: one long finale that keeps going and gets bigger, each one different, the big ending only at the end
{ const K = E.K, row = (ks, gap = 2) => E.buildShow(ks.map((k) => ({ g: 'fin', k, c: -1, gap })));
  assert.equal(E.K.fChain, 122); assert.ok(E.isFinale(K.fChain) && !E.FINALES.includes(K.fChain));
  const one = row([K.fGold]); assert.equal(one.show.ev[0][3], K.fGold);   // one finale alone is just as before
  for (const ks of [[K.finale, K.finale], [K.fGold, K.fRainbow, K.fMega], [K.fHearts, K.fUSA, K.fChase, K.fThunder, K.fShapes, K.fFalls, K.fCandy, K.fHomer]]) {
    const b = row(ks), ev = b.show.ev; assert.equal(ev.length, ks.length); assert.ok(ev.every((e) => e[3] === K.fChain));
    const back = E.decode(E.encode(b.show)); assert.deepEqual(back.ev.map((e) => E.chainOf(e[1], e[2])), ks.map((f, i) => ({ f, i, n: ks.length })));
    const parts = back.ev.map((e) => E.finale(e[1], e[2], e[4], e[3]).map((q) => [q[0] + e[0], ...q.slice(1)]));
    const all = parts.flat().sort((p, q) => p[0] - q[0]), end = Math.max(...all.map((e) => e[0])), len = E.lengthOf(back.ev);
    assert.ok(all.every((e) => E.KINDS[e[3]] && !E.isFinale(e[3]) && e[1] >= 0 && e[1] <= 1 && e[2] >= 0 && e[2] <= 1 && E.COLORS[e[4]] && e[5] >= 0 && e[5] <= 2));
    assert.ok(len > end + 4000 && len < end + 6000 && end > 4500 * ks.length + 8000, `${ks.length} ${end}`);
    for (let t = 1500; t < end - 600; t += 500) assert.ok(all.some((e) => e[0] >= t && e[0] < t + 1200), `no gap at ${t} in ${ks.length}`);   // never quiet in the middle
    const rate = (a, z) => all.filter((e) => e[0] >= a && e[0] < z).length / (z - a); assert.ok(rate(end - 6000, end) > rate(0, 6000) * 1.5);   // the end is busier than the start
    if (ks[0] === ks[1]) assert.notDeepEqual(parts[0].slice(0, 30).map((e) => e.slice(1)), parts[1].slice(0, 30).map((e) => e.slice(1)));   // the same finale twice is two different mixes
    for (let i = 1; i < ev.length; i++) assert.ok(ev[i][0] < ev[i - 1][0] + E.lengthOf([[0, ...ev[i - 1].slice(1)]]) - 3500);   // each starts before the one before it is done
    console.log('  row of', ks.length, all.length, 'fireworks,', Math.round(end / 1000), 's');
  }
  const long = row(Array(10).fill(K.finale)).show.ev; assert.deepEqual(long.map((e) => E.chainOf(e[1], e[2]).n), [8, 8, 8, 8, 8, 8, 8, 8, 2, 2]);
  const gapped = E.buildShow([{ g: 'fin', k: K.fGold }, { g: 'open' }, { g: 'fin', k: K.fGold }]).show.ev; assert.ok(gapped.every((e) => e[3] !== K.fChain));
  for (let i = 0; i < 20; i++) { const rm = E.readyMade(i * 7919 + 1); assert.equal(rm.ev.filter((e) => e[3] === K.fChain).length, 2); assert.ok(E.decode(E.encode(rm))); } }
console.log('OK', 'finale', f.length, 'ready-made', sh.ev.length, E.lengthOf(sh.ev) / 1000, 's, link', s.length);
// ✏️ names of saved shows: kept through merges, the newest name wins, filtered, and older saves still work
{ const s = E.encode({ sc: 1, ev: [[0, .5, .5, 0, 1, 1]] }), base = { n: 3, s, t: 5 };
  const a = { shows: { s1aaaa: { ...base, m: 'Grandpa Party', mt: 10 } } }, b = { shows: { s1aaaa: { ...base } } };
  assert.equal(E.merge(a, b).shows.s1aaaa.m, 'Grandpa Party'); assert.equal(E.merge(b, a).shows.s1aaaa.m, 'Grandpa Party');
  const c = { shows: { s1aaaa: { ...base, m: 'New Year', mt: 20 } } }; assert.equal(E.merge(a, c).shows.s1aaaa.m, 'New Year'); assert.equal(E.merge(c, a).shows.s1aaaa.m, 'New Year');
  const off = { shows: { s1aaaa: { ...base, mt: 30 } } }; assert.equal(E.merge(c, off).shows.s1aaaa.m, undefined); assert.equal(E.merge(off, c).shows.s1aaaa.m, undefined);
  assert.equal(E.merge({ shows: { s1aaaa: { ...base, m: 'you are stupid', mt: 9 } } }, empty()).shows.s1aaaa.m, undefined);
  assert.equal(E.showTitle(E.merge(b, E.empty()).shows.s1aaaa), 'Show 3');
  assert.equal(E.showName('  My   <b>big</b> show  '), 'My bbig/b show'); assert.ok(E.showName('x'.repeat(60)).length === E.NAME_MAX);
  assert.ok(E.nameOk('Mia’s 4th of July 🎆') && !E.nameOk('🎆🎆') && !E.nameOk('')); }
function empty() { return E.empty(); }
console.log('OK names');
