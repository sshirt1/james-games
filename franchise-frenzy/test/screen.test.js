// The screen in a real browser: two devices on one account stay in step, clicks land anywhere on a button, and the roster
// and shop say who helps. node franchise-frenzy/test/screen.test.js [folder for screenshots]   (needs Playwright)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const FF = require('../engine.js'), ROOT = path.join(__dirname, '..', '..'), out = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
// a pretend account, with the same rules as franchise_frenzy_save() and _load()
const ACCOUNT = `const h=()=>{};export const account={enabled:true,user:{id:'u1',name:'Tester'}};export const signIn=h,signOut=h,setAvatar=h,verify=async()=>{};
  export const supabaseClient={rpc:async(n,a)=>({data:JSON.parse(await window.__rpc(n,JSON.stringify(a||{}))),error:null})};`;
let row = null;
const rpc = (name, a) => { a = JSON.parse(a);
  if (name === 'franchise_frenzy_load') return JSON.stringify(row);
  if (row && a.p_rev < row.rev) return JSON.stringify({ ok: false, ...row });
  row = { state: a.p_state, rev: (row ? row.rev : 0) + 1 }; return JSON.stringify({ ok: true, rev: row.rev }); };
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(d); }); }).listen(0);
  const url = `http://localhost:${server.address().port}/franchise-frenzy/`, browser = await chromium.launch(), errors = [];
  const device = async (viewport) => { const c = await browser.newContext({ viewport, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await c.newPage(); await p.exposeFunction('__rpc', rpc);
    await p.route('**/pinochle/js/account.js', (r) => r.fulfill({ contentType: 'text/javascript', body: ACCOUNT })); await p.route('**/pinochle/js/usage.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
    p.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); }); await p.goto(url); await p.waitForFunction(() => window.franchiseFrenzy?.cloud.state === 'ok'); return p; };
  // the account's save: a level 12 season at the old prices, just started
  const S = FF.newGame(); S.level = 11; S.gems = 900; S.fame = 200; S.cards = { bb7: 1, bk5: 3, fb7: 1, bb0: 8, 'ev-winter': 1, bk15: 1 }; S.franchise.named = true; S.lifetime = 1e54; S.buy = 1; S.hypeReadyAt = 0;
  S.main = FF.newBoard(11); S.main.stations[0].lv = 101; S.main.coins = S.main.earned = 5e7; row = { state: S, rev: 5 };
  const pc = await device({ width: 1180, height: 820 }), phone = await device({ width: 390, height: 844 });
  const see = (p, f) => p.evaluate(f), get = (p) => see(p, () => { const s = window.franchiseFrenzy.S; return { lv: s.main.stations[0].lv, gems: s.gems, level: s.level, p: s.main.p }; });
  assert.deepEqual(await get(pc), { lv: 101, gems: 900, level: 11, p: FF.PRICES });
  for (const p of [pc, phone]) await p.click('#playBtn');
  // clicks anywhere on the blue button, corners and words, held down for a moment as a mouse does
  await see(pc, () => { window.franchiseFrenzy.S.main.coins = 1e60; });
  await pc.waitForTimeout(100); const box = await pc.locator('[data-buy="0"]').boundingBox(); let want = 101;
  for (const [x, y] of [[0.05, 0.5], [0.95, 0.5], [0.5, 0.3], [0.45, 0.3], [0.5, 0.75], [0.4, 0.75], [0.5, 0.06], [0.5, 0.94]]) { await pc.mouse.move(box.x + box.width * x, box.y + box.height * y); await pc.mouse.down(); await pc.waitForTimeout(60); await pc.mouse.up(); want++; assert.equal((await get(pc)).lv, want, `click at ${x}, ${y}`); }
  // it's on the account within seconds, and the phone has it as soon as somebody looks at it
  await pc.waitForFunction(() => window.franchiseFrenzy.cloud.rev > 0); await pc.waitForTimeout(9500);
  assert.equal(row.state.main.stations[0].lv, want, 'sent within seconds');
  await see(phone, () => dispatchEvent(new Event('focus'))); await phone.waitForTimeout(500); assert.equal((await get(phone)).lv, want, 'the phone caught up');
  // played on the phone; the computer, left open and untouched, takes it over, even when the first thing there is a tap
  await see(phone, () => { window.franchiseFrenzy.S.gems = 700; document.querySelector('[data-buy="0"]').click(); }); want++;
  await phone.waitForTimeout(9500); assert.equal(row.state.gems, 700);
  await see(pc, () => { dispatchEvent(new Event('focus')); document.querySelector('[data-buy="0"]').click(); }); await pc.waitForTimeout(500);
  const now = await get(pc); assert.equal(now.gems, 700, 'the computer has what the phone did'); assert.equal(now.lv, want);
  if (out) await pc.screenshot({ path: path.join(out, 'field.png') });
  // the roster: pick a money maker to see who helps it
  await pc.click('#rosterBtn'); const all = await pc.locator('.cardx').count(); await pc.click('[data-rk="7"]'); const few = await pc.locator('.cardx').count(); assert(few > 5 && few < all);
  assert(/World TV|Movie/.test(await pc.locator('.helps').innerText())); if (out) await pc.screenshot({ path: path.join(out, 'roster.png') });
  await pc.click('[data-close]'); await pc.click('#shopBtn'); assert.equal(await pc.locator('.cardx').count(), 4); assert((await pc.locator('.gain').count()) >= 8); if (out) await pc.screenshot({ path: path.join(out, 'shop.png') });
  await phone.click('#rosterBtn'); await phone.click('[data-rk="5"]'); if (out) await phone.screenshot({ path: path.join(out, 'roster-phone.png') });
  await phone.click('[data-close]'); await phone.click('#shopBtn'); if (out) await phone.screenshot({ path: path.join(out, 'shop-phone.png') });
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('franchise-frenzy screen: all tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
