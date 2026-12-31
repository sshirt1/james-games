// The home page's three ways to play (ways.js) read fits.js. This checks fits.js agrees with the games themselves:
// 📬 ch with CHALLENGE_GAMES and TOGETHER (pinochle/js/rivals.js), 🎉 live (on, not async) with NIGHT_GAMES (pinochle/js/groups.js),
// and that every game with a tile has a line in fits.js and at least one way to play.  Run: node test/ways.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const win = {}; vm.runInNewContext(read('fits.js'), { window: win });
const FITS = win.JG_FITS;

const rivals = read('pinochle/js/rivals.js');
const CH = vm.runInNewContext(rivals.match(/export const CHALLENGE_GAMES = (\[.*?\]);\n/s)[1]);
const TOGETHER = vm.runInNewContext(`[...${rivals.match(/export const TOGETHER = (new Set\(\[.*?\]\));/s)[1]}]`);
const NIGHT = vm.runInNewContext(read('pinochle/js/groups.js').match(/export const NIGHT_GAMES = (\[.*?\]);\n/s)[1]);
const html = read('index.html');
const GAMES = vm.runInNewContext(`(${html.match(/const GAMES = (\[[\s\S]*?\n\]);\n/)[1]})`);

const set = (a) => [...new Set(a)].sort();
// 📬 challenges
assert.deepEqual(set(Object.keys(FITS).filter((f) => FITS[f].ch)), set(CH.map((g) => g[0])), 'fits.js ch must list exactly the games in CHALLENGE_GAMES');
const team = set(CH.filter((g) => g[3] || TOGETHER.includes(g[0])).map((g) => g[0]));
assert.deepEqual(set(Object.keys(FITS).filter((f) => FITS[f].ch === 'team')), team, "fits.js ch: 'team' must be the team games (4th item in CHALLENGE_GAMES, or TOGETHER)");
// 👥 group challenges: a game's own 📬 Group challenge box (its start screen has a heading starting with 📬)
for (const f of Object.keys(FITS).filter((x) => FITS[x].group)) assert.match(read(`${f}/game.js`), /📬 Group challenge/, `${f} is a group challenge in fits.js but has no 📬 Group challenge box`);
// 🎉 live
const live = set(Object.keys(FITS).filter((f) => FITS[f].on && !FITS[f].async));
assert.deepEqual(live, set(NIGHT.map((g) => g[0].replace(/-race$/, ''))), 'live games (on, not async) must match NIGHT_GAMES');
// every tile has a line and a way to play
for (const g of GAMES.filter((x) => !x.hidden)) {
  const x = FITS[g.folder];
  assert.ok(x, `${g.folder} needs a line in fits.js`);
  assert.ok(x.solo || x.ch || x.on || x.pass || x.local, `${g.folder} has no way to play in fits.js`);
}
for (const g of GAMES) assert.match(g.added || '', /^20\d\d-[01]\d-[0-3]\d$/, `${g.folder} needs added: 'YYYY-MM-DD' in GAMES (✨ New this week)`);
for (const [f, x] of Object.entries(FITS)) if (x.on) {
  assert.ok(Array.isArray(x.best), `${f} needs best: [a, b] in fits.js (the 🎉 live list shows it)`);
  assert.ok(x.best[0] >= x.on[0] && x.best[1] <= x.on[1] && x.best[0] <= x.best[1], `${f}: best must sit inside on`);
}
for (const f of Object.keys(FITS)) assert.ok(GAMES.some((g) => g.folder === f), `fits.js has ${f}, which isn't in GAMES`);
const n = (k) => GAMES.filter((g) => !g.hidden && FITS[g.folder] && k(FITS[g.folder])).length;
console.log(`ok: ${n((x) => x.solo)} solo, ${n((x) => x.ch)} challenge (${team.length} team, ${n((x) => x.group)} group), ${n((x) => x.on && !x.async)} live`);
