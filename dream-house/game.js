// 🏡 My House (its folder is still dream-house/): the screens, the shop and the saving. Rooms and rules: data.js. What things
// cost, in 🧱 Bricks: prices.js. Furniture: models.js. The 3D view: world.js. Bricks are earned by playing games all over the
// site (stats/supabase/bricks.sql); the database charges for things and knows what each player owns (supabase/my_house.sql).
import * as D from './data.js';
import * as M from './prices.js';
import { World, thumb } from './world.js';
import { brickState, setBricks, checkBricks, onBricks, watchReports } from '../pinochle/js/bricks.js';
import { account, signIn, verify, supabaseClient as sb } from '../pinochle/js/account.js';
const $ = (id) => document.getElementById(id), KEY = 'dreamHouse.v1', q = new URLSearchParams(location.search), CODE = q.get('house'), VISIT = /^[0-9a-f-]{36}$/.test(q.get('visit') || '') ? q.get('visit') : null;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
let W = null, H = null, P = null, coach = null, at = -1, mode = 'start', tab = 'sit', undo = [], open = '', night = false, tour = false, guest = null;   // tour: looking round the example house. guest: whose house this is, on a visit
const look = () => !!CODE || !!VISIT || tour;
watchReports(sb, account);
// what's saved: { house, owner: account id or null, rev: the account's version this came from, dirty: changed since then, code }
let S = { house: null, owner: null, rev: 0, dirty: false, code: null, own: null, ...(read() || {}) };
S.house = D.clean(S.house);
const mine = () => !!account.user && S.owner === account.user.id && !!S.own, purse = () => brickState()?.balance ?? 0;
let saveT = 0, sending = null;
const local = () => { if (!P && !look()) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
function changed() { if (P || look()) return; S.house = H; S.dirty = true; local(); clearTimeout(saveT); saveT = setTimeout(send, 2500); }
async function send() {
  clearTimeout(saveT); if (P || look() || !S.dirty || !account.user || !sb || S.owner !== account.user.id) return; if (sending) { await sending; return S.dirty ? send() : undefined; }
  const body = JSON.stringify(S.house); let done; sending = new Promise((r) => { done = r; });
  try {
    const { data, error } = await sb.rpc('my_house_save', { p_house: JSON.parse(body), p_rev: S.rev }); if (error) throw error;
    if (data.short) { S.own = data.own; S.dirty = false; S.rev = -1; local(); await connect(); toast('Your house was put back to the last saved one.'); return undefined; }   // this device had something the account doesn't own
    if (data.own) S.own = data.own;
    if (data.stale) { S.rev = data.rev; S.code = data.code; choose(D.clean(data.house)); } else { S.rev = data.rev; S.code = data.code; S.dirty = JSON.stringify(S.house) !== body; local(); }
  } catch (e) { console.warn('save', e); saveT = setTimeout(send, 30000); } finally { sending = null; done(); }
  return undefined;
}
addEventListener('pagehide', () => { if (S.dirty) send(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && S.dirty) send(); });
// Two different houses: this device's and the account's. Ask; never throw one away by itself.
function choose(other) {
  if (!other) return; const same = JSON.stringify(other) === JSON.stringify(S.house); if (same) { S.dirty = false; local(); return; }
  ask(`<h2>Which house do you want to keep?</h2><p>The house on this device and the one on your account are different. The other one will be replaced.</p><button class="w" data-v="here">🏡 This device: ${D.houseName(S.house)} (${rooms(S.house)})</button><button class="w" data-v="acct">🔑 My account: ${D.houseName(other)} (${rooms(other)})</button>`, (v) => { S.house = v === 'acct' ? other : S.house; S.dirty = v === 'here'; local(); H = S.house; undo = []; if (mode !== 'start') toHouse(); else { W.setHouse(H); openStart(); } if (S.dirty) send(); });
}
const rooms = (h) => (h.rooms.length === 1 ? '1 room' : `${h.rooms.length} rooms`);
async function connect() { // after signing in, or at the start: match this device with the account
  if (look() || !account.user || !sb) return;
  try {
    const { data, error } = await sb.rpc('my_house_load'); if (error) throw error; if (data.bricks) { const got = setBricks(data.bricks); if (data.bricks.new) toast(`🎁 ${data.bricks.balance} Bricks to start your house!`); else if (got) toast(`🧱 +${got} Bricks!`); }
    const theirs = D.clean(data.house), same = S.owner === account.user.id, had = S.house, old = !S.owner && had?.rooms.length ? had : null; S.own = data.own; S.code = data.code;
    if (!theirs) {
      const start = (h) => { S.owner = account.user.id; S.rev = 0; S.house = h; S.dirty = !!h; local(); H = S.house; if (h) send(); show(); };
      if (old && !data.own.started) { ask(`<h2>🏡 Bring your house along?</h2><p>You built ${D.houseName(old)} (${rooms(old)}) on this device. Keep it, with everything in it, as your first house!</p><button class="w big" data-v="y">🏡 Yes, bring it</button><button class="w" data-v="n">Start a new house</button>`, (v) => { if (v === 'n') { start(null); return; } sb.rpc('my_house_bring', { p_house: old }).then(({ data: b, error: e }) => { if (e || b?.no) { toast('That didn\'t work. Try again in a moment.'); return; } S.own = b.own; start(old); }); }); return; }
      start(same ? had : null); return;
    }
    S.owner = account.user.id;
    if (same && S.rev === data.rev) { S.rev = data.rev; local(); if (S.dirty) send(); draw(); return; }
    if (!same || !had?.rooms.length || !S.dirty) { S.house = theirs; S.rev = data.rev; S.dirty = false; local(); H = S.house; show(); } else { S.rev = data.rev; choose(theirs); }
  } catch (e) { console.warn('load', e); if (!S.own || S.owner !== account.user?.id) toast('Couldn\'t reach your house. Check your internet and try again.'); }
}
function show() { undo = []; if (mode === 'start') openStart(); else toHouse(); }

// ---- 🧱 the shop ----
const own = () => (P ? null : S.own || M.noStuff()), left = (k) => (P ? 1 : M.stored(own(), H)[k] || 0), free = (item) => !!P || M.hasPaint(own(), item);
const B = (n) => `🧱 ${n.toLocaleString('en-US')}`;
// Pay for { code: how many }. Gives back true once it's theirs.
let paying = false;
async function pay(items) {
  if (paying) return false; if (!mine() || !navigator.onLine) { toast('You need the internet to buy things.'); return false; } paying = true;
  const req = Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  try {
    let r; for (let i = 0; i < 3; i++) { r = await sb.rpc('my_house_buy', { p_items: items, p_req: req }); if (!r.error || !/fetch|network/i.test(r.error.message)) break; await new Promise((ok) => setTimeout(ok, 900)); }
    if (r.error) throw r.error; S.own = r.data.own; setBricks(r.data.bricks); local(); return true;
  } catch (e) { console.warn('buy', e); toast(/not enough/.test(e.message) ? 'You don\'t have enough Bricks for that yet.' : 'That didn\'t work, so you didn\'t pay. Try again in a moment.'); checkBricks({ quiet: true }).then(draw); return false; } finally { paying = false; }
}
// Ask before buying. pic: something to look at, then: what to do once it's paid, no: when they'd rather not
function shop({ pic = '', name, text = '', items, then, no }) {
  const cost = items.room ? M.roomPrice(S.own) : M.costOf(items), have = purse(), short = cost - have;
  ask(`<div class="buy">${pic}<h2>${name}</h2>${text ? `<p>${text}</p>` : ''}<p class="cost">${B(cost)}</p><p>${short > 0 ? `You have ${B(have)}. You need <b>${short.toLocaleString('en-US')} more</b>. Play games to earn them!` : `You have ${B(have)}. You'll have ${B(have - cost)} left.`}</p></div>${short > 0 ? '<button class="w" data-v="how">🧱 How to earn Bricks</button><button class="w big" data-v="x">OK</button>' : '<button class="w big" data-v="buy">✅ Buy it</button><button class="w" data-v="x">Not now</button>'}`, (v) => {
    if (v === 'how') { no?.(); purseBox(); return 'stay'; } if (v !== 'buy') { no?.(); return undefined; }
    pay(items).then((ok) => { if (ok) then(); else no?.(); draw(); }); return undefined;
  }).oncancel = () => no?.();
}
const shot = (k, c) => `<img class="shot" alt="" src="${thumb(k, c ?? D.THINGS[k][5])}">`;
const WAYS = (R) => [['🏅', 'Earn a medal', `${R.medal1} to ${R.medal4}`], ['🧩', 'Solve Daily Fours or Daily Five', `${R.daily} each`], ['🏆', 'Win a game', R.game + R.win], ['🎮', 'Finish a game', R.game], ['👋', 'Come back each day', R.visit], ['🎁', 'Collect a friend\'s gift', R.friend]];
const FROM = { gift: '🎁 Welcome gift', visit: '👋 Came back', daily: '🧩 Daily puzzle', game: '🎮 Finished a game', win: '🏆 Won a game', medal: '🏅 New medal', spend: '🛒 Shopping', friend: '🎁 From a friend' };
async function purseBox() {
  if (!account.user) { login('You earn Bricks when you\'re signed in.'); return; } const b = brickState(); ask(`<h2>${B(b?.balance ?? 0)} Bricks</h2><p>⏳ One moment…</p><button class="w" data-v="x">Close</button>`);
  const { data } = await sb.rpc('jg_bricks', { p_log: true }); if (!data) { toast('Couldn\'t check just now. Try again in a moment.'); $('dlg').close(); return; } setBricks(data); if (!$('dlg').open) return; const n = Math.min(data.today, data.cap);
  ask(`<h2>${B(data.balance)} Bricks</h2><p>Today: <b>${n} of ${data.cap}</b>${n >= data.cap ? '. All done, more tomorrow!' : ''}</p><div class="meter"><i style="width:${100 * n / data.cap}%"></i></div><h3>How to earn them</h3><ul class="ways">${WAYS(data.rules).map(([e, t, x]) => `<li><span>${e}</span>${t}<b>+${x}</b></li>`).join('')}</ul><p class="sm">Medals and gifts don't count toward the ${data.cap} a day. Send your friends Bricks from 👥 Friends on the home page. Games you play signed in that keep a score on the Leaderboard count, and so do challenges with a friend.</p>${data.log.length ? `<h3>Lately</h3><ul class="ways">${data.log.slice(0, 12).map((l) => `<li>${FROM[l.kind] || '🧱 Bricks'}<b class="${l.n < 0 ? 'out' : ''}">${l.n > 0 ? '+' : '−'}${Math.abs(l.n)}</b></li>`).join('')}</ul>` : ''}<a class="w big" href="../">🎮 Play a game</a><button class="w" data-v="x">Close</button>`); draw();
}
onBricks(() => { const e = $('purse'); if (e) e.textContent = B(purse()); });

// ---- little helpers ----
let tt; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('toast').hidden = true; }, 2600); }
function ask(html, then) { const d = $('dlg'); d.innerHTML = html; d.oncancel = null; d.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; if (then?.(b.dataset.v) !== 'stay') d.close(); }; if (!d.open) d.showModal(); return d; }
const room = () => H.rooms[at];
const snap = () => { undo.push(JSON.stringify(H)); if (undo.length > 40) undo.shift(); };
const pressed = (b) => `aria-pressed="${!!b}"`;

// ---- screens ----
function toHouse(level = at >= 0 ? D.level(H.rooms[at]?.at ?? 0) : W.level) { mode = 'house'; at = -1; W.level = level && (P ? 0 : look() ? D.hasUpstairs(H) : own().up) ? 1 : 0; open = ''; W.setHouse(H, !look()); W.go('house'); draw(); }
function toRoom(i) { mode = 'room'; at = i; open = ''; undo = []; tab = D.ROOMS[room().type].open ? 'yard' : { bedroom: 'sleep', kitchen: 'cook', bathroom: 'wash', play: 'play', kids: 'play', dining: 'table', study: 'store', party: 'pets', arcade: 'party', music: 'party', theater: 'party', glam: 'magic', sweets: 'sweet' }[room().type] || 'sit'; if (P) tab = 'sit'; W.go('room', i); draw(); }
function toWalk() { mode = 'walk'; W.go('walk', at); draw(); if (!P) toast('Drag to look around. Tap the floor to walk.'); }
function draw() {
  $('start').hidden = mode !== 'start'; document.body.classList.toggle('prac', !!P); const R = at >= 0 && H.rooms[at];
  const V = look(), edit = !V && !P;
  $('top').innerHTML = mode === 'start' ? '' : `<a class="ic" href="../" aria-label="All games">🏠</a>${mode === 'house' || P ? '<button class="ic" data-a="menu" aria-label="Start screen">☰</button>' : ''}${mode !== 'house' ? `<button class="ic" data-a="back" style="font-weight:700;font-size:18px">⬅️ ${mode === 'walk' ? 'Out' : 'House'}</button>` : ''}
    <${mode === 'house' && edit ? 'button data-a="rename"' : 'div'} class="name">${R ? D.ROOMS[R.type].name : guest ? `${guest.name.replace(/[&<>"]/g, '')}'s ${D.houseName(H)}` : D.houseName(H)}</${mode === 'house' && edit ? 'button' : 'div'}><span class="sp"></span>${edit ? `<button class="ic purse" id="purse" data-a="purse" aria-label="My Bricks">${B(purse())}</button>` : guest ? `<button class="ic" data-a="heart" ${pressed(guest.mine)} aria-label="Heart">${guest.mine ? '❤️' : '🤍'} ${guest.hearts || ''}</button>` : ''}`;
  $('side').innerHTML = mode === 'start' ? '' : `<button class="ic" data-a="night" aria-label="${night ? 'Day' : 'Night'}">${night ? '☀️' : '🌙'}</button>${mode === 'house' && edit ? '<button class="ic" data-a="friends" aria-label="Visit friends">👥</button><button class="ic" data-a="share" aria-label="Share my house">🔗</button>' : ''}${mode === 'room' ? '<button class="ic" data-a="walk" aria-label="Walk inside">🚶</button>' : ''}${mode === 'room' && edit ? `<button class="ic" data-a="undo" aria-label="Undo" ${undo.length ? '' : 'disabled style="opacity:.45"'}>↩️</button><button class="ic" data-a="room" aria-label="Room options">⚙️</button>` : ''}`;
  let h = '';
  if (mode === 'house') h = `${floors(V)}<p class="hint">${V ? '👀 You\'re visiting! Tap a room to look inside.' : W.level && !D.hasUpstairs(H) ? 'Tap a ➕ to build a room upstairs. It goes on top of a room downstairs.' : H.rooms.length ? 'Tap a room to decorate it, or tap ➕ to add one.' : 'Tap a ➕ to add your first room!'}</p>`;
  else if (mode === 'room' && !V && open === 'cols' && W.sel) h = `${palTabs(W.sel.c)}<div class="things sws">${swatches('c', W.sel.c)}</div>`;
  else if (mode === 'room' && !V) {
    const yard = D.ROOMS[R.type].open, groups = D.GROUPS.filter(([g]) => !(yard && g === 'wall')), box = P ? {} : M.stored(own(), H), boxed = Object.keys(box).filter((k) => !(yard && D.isWall(k))); if (tab === 'mine' && !boxed.length) tab = 'sit';
    h = `<div class="tabs">${boxed.length ? `<button data-tab="mine" ${pressed(tab === 'mine')}>📦 Mine</button>` : ''}${groups.map(([g, e, n]) => `<button data-tab="${g}" ${pressed(tab === g)}>${e} ${n}</button>`).join('')}${yard ? '' : `<button data-tab="paint" ${pressed(tab === 'paint')}>🎨 Wallpaper</button>`}<button data-tab="floor" ${pressed(tab === 'floor')}>🪵 Floor</button></div>`;
    if (tab === 'paint') h += `<div class="things" style="align-items:center">${D.WALLS.map((p) => `<button class="pat" data-pat="${p}" ${pressed(R.wall[0] === p)}><canvas data-p="${p}" width="140" height="80"></canvas>${tag(`wall:${p}`, p[0].toUpperCase() + p.slice(1))}</button>`).join('')}</div>${palTabs(R.wall[1])}<div class="things sws">${swatches('wc', R.wall[1])}</div>`;
    else if (tab === 'floor') h += `<div class="things">${D.FLOORS.map(([k, n], i) => `<button data-floor="${i}" ${pressed(R.floor === i)}><span class="ph" style="border-radius:12px;background:${FLOORCSS[k]}"></span>${tag(`floor:${i}`, n)}</button>`).join('')}</div>`;
    else h += `<div class="things">${(tab === 'mine' ? boxed : Object.keys(D.THINGS).filter((k) => D.THINGS[k][1] === tab).sort((a, b) => M.PRICE[a] - M.PRICE[b])).map((k) => `<button data-add="${k}"><span class="ph" data-th="${k}"></span><span class="nm">${D.THINGS[k][0]}</span>${P ? '' : box[k] ? `<b class="tg have">📦 ${box[k]}</b>` : `<b class="tg ${M.PRICE[k] > purse() ? 'far' : ''}">${B(M.PRICE[k])}</b>`}</button>`).join('')}</div>`;
  } else if (mode === 'room') h = '<p class="hint">👀 Just looking! Tap 🚶 to walk around inside.</p>';
  const old = [...$('bar').querySelectorAll('.things')].map((x) => x.scrollLeft), oldT = $('bar').querySelector('.tabs')?.scrollLeft || 0, key = mode + at + tab + open + (open || tab === 'paint' ? pal : ''), keep = $('bar').dataset.t === key; $('bar').innerHTML = h; $('bar').dataset.t = key; const ts = $('bar').querySelector('.tabs'); if (ts) { ts.scrollLeft = oldT; if (!keep) ts.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } $('bar').querySelectorAll('.things').forEach((x, i) => { if (keep) x.scrollLeft = old[i] || 0; else x.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  for (const c of $('bar').querySelectorAll('canvas[data-p]')) pattern(c, D.COLORS[R.wall[1]][1]); thumbs(); pickBox(); tip();
}
// 🪜 the two floors: a switch once there are two, the way to buy the second one before that
function floors(V) {
  if (V ? !D.hasUpstairs(H) : P || !H.rooms.length) return ''; const has = V || own().up;
  return `<div class="fls"><button data-fl="1" ${pressed(W.level === 1)}>⬆️ Upstairs${has ? '' : !M.canGoUp(own()) ? ' 🔒' : ` <b class="tg ${M.UPSTAIRS > purse() ? 'far' : ''}">${B(M.UPSTAIRS)}</b>`}</button><button data-fl="0" ${pressed(W.level === 0)}>⬇️ Downstairs</button></div>`;
}
function goFloor(n) {
  if (n && !look() && !own().up) { if (!M.canGoUp(own())) { const n = own().rooms; ask(`<div style="font-size:60px;line-height:1.1">🏠⬆️</div><h2>A second floor!</h2><p>It opens once you have all <b>9 rooms</b> downstairs. You have <b>${n}</b>, so ${9 - n} to go!</p><p>Then it costs ${B(M.UPSTAIRS)}.</p><button class="w big" data-v="x">👍 Got it</button>`); return; }
    if (!H.rooms.some((r) => !D.ROOMS[r.type].open)) { toast('Build a room downstairs first!'); return; }
    shop({ pic: '<div style="font-size:60px;line-height:1.1">🏠⬆️</div>', name: 'Add a second floor!', text: 'A whole new floor for your house, with one more room to put on it. Later you can fill it with up to 9 rooms, even a yard on the roof.', items: { upstairs: 1 }, then: () => { toHouse(1); toast('🎉 Your house has an upstairs! Tap a ➕.'); } }); return; }
  if (W.level !== n) { W.setLevel(n); draw(); }
}
const tag = (item, name) => (free(item) ? name : `<span class="nm">${name}</span><b class="tg ${M.PRICE[item] > purse() ? 'far' : ''}">${B(M.PRICE[item])}</b>`);
// ---- colors ---- sorted into tabs; each swatch shows its finish
let pal = '';
const palOf = (c) => D.PALETTES.find(([, , f]) => f(D.finish(c)))[1];
const palTabs = (c) => { pal ||= palOf(c); return `<div class="tabs pals">${D.PALETTES.map(([e, n]) => `<button data-pal="${n}" ${pressed(pal === n)}>${e} ${n}</button>`).join('')}${open === 'cols' ? '<button data-pal="ok" class="okb">✅ Done</button>' : ''}</div>`; };
const swatches = (d, on) => D.COLORS.map((c, i) => (D.PALETTES.find(([, n]) => n === pal)[2](c[2]) ? `<button class="sw" data-${d}="${i}" style="background:${paintCSS(i)}" aria-label="${c[0]}" title="${c[0]}" ${pressed(on === i)}>${free(`color:${i}`) || (d === 'c' && W.sel && D.THINGS[W.sel.k][5] === i) ? '' : `<b class="tg">${M.PRICE[`color:${i}`]}</b>`}</button>` : '')).join('');
const HEART = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23ff3d86' d='M12 19C4 13 4 7 8 6c2 0 3 1 4 3 1-2 2-3 4-3 4 1 4 7-4 13z'/%3E%3C/svg%3E")`;
const GLIT = 'radial-gradient(circle at 22% 30%,#fff 0 3%,transparent 6%),radial-gradient(circle at 68% 18%,#fff 0 4%,transparent 7%),radial-gradient(circle at 48% 55%,#fff 0 3%,transparent 6%),radial-gradient(circle at 78% 62%,#fff 0 4%,transparent 7%),radial-gradient(circle at 30% 76%,#fff 0 4%,transparent 7%),radial-gradient(circle at 58% 84%,#fff 0 3%,transparent 6%),radial-gradient(circle at 14% 54%,#ffffffb0 0 3%,transparent 6%),radial-gradient(circle at 87% 40%,#ffffffb0 0 3%,transparent 6%)', RB = '#ff5a6e,#ff9f43,#ffe14d,#5bd66f,#3fb6ff,#8a6cff,#ff6fd0';
function paintCSS(i) {
  const [, c, f] = D.COLORS[i]; if (!f) return c;
  return { metal: `linear-gradient(135deg,color-mix(in srgb,${c},#fff 70%) 8%,${c} 34%,color-mix(in srgb,${c},#000 38%) 56%,color-mix(in srgb,${c},#fff 55%) 74%,${c})`, glitter: `${GLIT},linear-gradient(135deg,color-mix(in srgb,${c},#fff 30%),color-mix(in srgb,${c},#000 22%))`, rainbowglitter: `${GLIT},linear-gradient(135deg,${RB})`, neon: `radial-gradient(circle,#fff 0 10%,${c} 48%,color-mix(in srgb,${c},#000 25%))`, rainbow: `linear-gradient(${RB})`, pearl: 'linear-gradient(130deg,#ffd6f2,#e7dcff 30%,#c9f1ff 55%,#e9ffe9 75%,#fff0c9)', mermaid: 'radial-gradient(circle at 50% 0,#d7c4ff 0 38%,transparent 42%) 0 0/18px 14px,radial-gradient(circle at 50% 0,#9ff5e4 0 38%,transparent 42%) 9px 7px/18px 14px,#2ba7ab', galaxy: 'radial-gradient(circle at 25% 30%,#fff 0 2%,transparent 4%),radial-gradient(circle at 70% 62%,#fff 0 3%,transparent 5%),radial-gradient(circle at 60% 25%,#d43cbe99,transparent 45%),radial-gradient(circle at 30% 75%,#466eff99,transparent 45%),#1b1548', hearts: `${HEART} 50%/26px,#ffd3e4`, leopard: 'radial-gradient(circle,#b27a35 0 24%,#3a2413 26% 44%,transparent 47%) 0 0/20px 20px,#e6b567', zebra: 'repeating-linear-gradient(115deg,#fafafa 0 7px,#1d1d22 7px 12px)', cow: 'radial-gradient(ellipse at 28% 30%,#26262c 0 20%,transparent 22%),radial-gradient(ellipse at 74% 66%,#26262c 0 23%,transparent 25%),#fdfdfd', checks: 'repeating-conic-gradient(#22242b 0 25%,#fff 0 50%) 0 0/18px 18px', confetti: 'radial-gradient(circle at 25% 30%,#ff5a6e 0 7%,transparent 9%),radial-gradient(circle at 65% 24%,#3fb6ff 0 7%,transparent 9%),radial-gradient(circle at 45% 55%,#ffb938 0 7%,transparent 9%),radial-gradient(circle at 76% 62%,#5bd66f 0 7%,transparent 9%),radial-gradient(circle at 28% 76%,#8a6cff 0 7%,transparent 9%),#fff', clouds: 'radial-gradient(circle at 38% 52%,#fff 0 18%,transparent 20%),radial-gradient(circle at 60% 56%,#fff 0 15%,transparent 17%),#86cbff', camo: 'radial-gradient(ellipse at 30% 35%,#4d5c34 0 26%,transparent 28%),radial-gradient(ellipse at 70% 60%,#a89f6b 0 24%,transparent 26%),radial-gradient(ellipse at 40% 85%,#3b3a2a 0 16%,transparent 18%),#7c8b4f' }[f];
}
const FLOORCSS = { glitpink: `${GLIT},#ff6cb6`, glitgold: `${GLIT},#f0b73a`, glitpurple: `${GLIT},#9b5cf2`, goldtile: 'linear-gradient(#7d5a20 0 0) 50%/2px 100% no-repeat,linear-gradient(#7d5a20 0 0) 50%/100% 2px no-repeat,linear-gradient(135deg,#fff0b8,#e2ab3c 45%,#b98321 60%,#ffe08a)', rainbow: `linear-gradient(${RB})`, disco: 'conic-gradient(#ff3fae 25%,#35c6ff 0 50%,#fff14a 0 75%,#b45cff 0) 0 0/38px 38px', galaxy: 'radial-gradient(circle at 25% 30%,#fff 0 2%,transparent 4%),radial-gradient(circle at 60% 25%,#d43cbe99,transparent 45%),radial-gradient(circle at 30% 75%,#466eff99,transparent 45%),#1b1548', candy: 'repeating-conic-gradient(#ff5f9e 0 30deg,#fff 0 60deg)', ice: 'linear-gradient(120deg,#e9faff,#bfe7f8 45%,#fff 52%,#c9ecfa)', lava: 'radial-gradient(circle at 30% 30%,#33211f 0 22%,transparent 26%),radial-gradient(circle at 72% 62%,#33211f 0 26%,transparent 30%),#ff7a1c', cloud: 'radial-gradient(circle at 38% 50%,#fff 0 24%,transparent 40%),radial-gradient(circle at 70% 40%,#fff 0 16%,transparent 32%),#bfe4ff', hearts: `${HEART} 50%/26px,#ffd3e4`, water: 'repeating-radial-gradient(circle at 40% 40%,#35b7d9 0 9px,#7fdcf0 9px 12px)', snow: `${GLIT},#eaf2fb`, oak: 'repeating-linear-gradient(0deg,#c99a63 0 15px,#a97a45 15px 17px)', dark: 'repeating-linear-gradient(0deg,#6b452b 0 15px,#46291a 15px 17px)', white: 'repeating-linear-gradient(0deg,#e9e3d8 0 15px,#c4baa8 15px 17px)', zigzag: 'repeating-linear-gradient(45deg,#cda06b 0 10px,#b07f49 10px 20px)', tile: 'repeating-conic-gradient(#fff 0 25%,#edf0f2 0 50%) 0 0/28px 28px', check: 'repeating-conic-gradient(#34373f 0 25%,#f6f4ef 0 50%) 0 0/36px 36px', marble: 'linear-gradient(130deg,#fff 20%,#dcdadd 34%,#fbfaf8 40%,#e6e3e4 66%,#fff 72%)', carpet: '#dfd3c1', blue: '#5a83b8', pinkc: '#ecabc4', grass: '#79ad58', sand: '#ecd6a4', stone: 'radial-gradient(circle at 25% 25%,#cbc6bb 0 28%,transparent 30%) 0 0/36px 36px,#79ad58', space: 'radial-gradient(circle at 40% 40%,#70728a 0 22%,transparent 24%) 0 0/34px 34px,#8b8d9b' };
function pattern(c, col) { const g = c.getContext('2d'), p = c.dataset.p; g.fillStyle = col; g.fillRect(0, 0, 140, 80); g.fillStyle = 'rgba(255,255,255,.45)'; if (p === 'stripes') for (let x = 0; x < 140; x += 28) g.fillRect(x, 0, 14, 80); if (p === 'dots') for (let i = 0; i < 28; i++) { g.beginPath(); g.arc((i % 7) * 22 + (i / 7 & 1 ? 11 : 0) + 6, Math.floor(i / 7) * 22 + 8, 5, 0, 7); g.fill(); } if (p === 'stars') { g.font = '22px sans-serif'; for (let i = 0; i < 9; i++) g.fillText('★', (i * 47) % 125, 24 + (i * 31) % 54); } if (p === 'panels') for (let x = 0; x < 140; x += 18) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 0, 2, 80); } if (p === 'bricks') for (let y = 0; y < 5; y++) { g.fillRect(0, y * 16, 140, 2); for (let x = 0; x < 5; x++) g.fillRect(x * 34 + (y % 2 ? 17 : 0), y * 16, 2, 16); } if (p === 'tiles') { for (let i = 0; i < 8; i++) { g.fillRect(i * 20, 0, 2, 80); g.fillRect(0, i * 20, 140, 2); } } const HU = ['#ff7b8a', '#ffb066', '#ffe57a', '#86dd92', '#74c8ff', '#a692ff', '#ff9adc'];
  if (p === 'hearts') { g.font = '24px sans-serif'; g.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 10; i++) g.fillText('♥', (i % 5) * 28 + (i > 4 ? 14 : 2), i > 4 ? 66 : 32); } if (p === 'clouds') { g.fillStyle = '#fff'; for (const [x, y] of [[34, 28], [100, 50], [44, 68]]) for (const [a, b, r] of [[-12, 3, 8], [0, -3, 12], [12, 2, 9]]) { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.fill(); } } if (p === 'rainbow') HU.forEach((c2, i) => { g.fillStyle = c2; g.fillRect(0, i * 80 / 7, 140, 12); });
  if (p === 'diamonds') for (let i = 0; i < 18; i++) { const x = (i % 6) * 28 + (Math.floor(i / 6) % 2 ? 14 : 0), y = Math.floor(i / 6) * 28 + 12; g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 13, y); g.lineTo(x, y + 13); g.lineTo(x - 13, y); g.fill(); } if (p === 'zigzag') { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 9; for (let y = 0; y < 4; y++) { g.beginPath(); for (let x = 0; x < 12; x++) g.lineTo(x * 14, y * 26 + (x % 2 ? 13 : 0)); g.stroke(); } } if (p === 'checks') for (let i = 0; i < 28; i++) if ((i % 7 + Math.floor(i / 7)) % 2) g.fillRect((i % 7) * 20, Math.floor(i / 7) * 20, 20, 20);
  if (p === 'confetti' || p === 'sprinkles') for (let i = 0; i < 34; i++) { g.save(); g.translate((i * 53) % 140, (i * 29) % 80); g.rotate(i); g.fillStyle = HU[i % 7]; g.fillRect(-7, -2.5, p === 'sprinkles' ? 14 : 8, 5); g.restore(); } if (p === 'galaxy') { g.fillStyle = '#17123f'; g.fillRect(0, 0, 140, 80); for (const [x, y, c2] of [[40, 30, '#d43cbe'], [100, 50, '#466eff']]) { const r2 = g.createRadialGradient(x, y, 0, x, y, 50); r2.addColorStop(0, c2 + 'aa'); r2.addColorStop(1, c2 + '00'); g.fillStyle = r2; g.fillRect(0, 0, 140, 80); } g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) g.fillRect((i * 53) % 140, (i * 31) % 80, 2, 2); }
  if (p === 'icecream') for (let i = 0; i < 6; i++) { const x = (i % 3) * 46 + (i > 2 ? 44 : 22), y = i > 2 ? 56 : 18; g.fillStyle = '#dca35c'; g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.lineTo(x, y + 18); g.fill(); g.fillStyle = HU[i]; g.beginPath(); g.arc(x, y - 3, 10, 0, 7); g.fill(); }
  if (p === 'leaves') { g.fillStyle = 'rgba(20,70,20,.35)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse((i * 37) % 140, (i * 23) % 80, 14, 6, i, 0, 7); g.fill(); } } }
// draw the furniture pictures a few at a time, so opening a tab never waits
let thT = 0; function thumbs() { clearTimeout(thT); const next = () => { const e = $('bar').querySelector('[data-th]'); if (!e) return; const k = e.dataset.th, i = new Image(); i.alt = ''; i.src = thumb(k, D.THINGS[k][5]); e.replaceWith(i); thT = setTimeout(next, 4); }; next(); }

// ---- the box over the picked thing ----
function pickBox() {
  const b = $('pick'), t = W.sel; b.hidden = !t || mode !== 'room' || look(); if (b.hidden) return; const wall = D.isWall(t.k);
  b.innerHTML = `${wall ? '' : '<button data-p="turn" aria-label="Turn it">🔄</button>'}<button data-p="cols" aria-label="Color">🎨</button><button data-p="copy" aria-label="Make another">➕</button><button class="bad" data-p="del" aria-label="Take it out">🗑️</button><button data-p="ok" aria-label="Done">✅</button>`; movePick();
}
function movePick() { const b = $('pick'), t = W.sel; if (b.hidden || !t) return; const p = W.screenOf(t); if (!p) return; const w = b.offsetWidth / 2 + 6, top = 64 + b.offsetHeight; let y = p[1] - 64; if (y < top) y = Math.min(p[1] + 90 + b.offsetHeight, $('view').clientHeight - 6); b.style.left = Math.max(w, Math.min(innerWidth - w, p[0])) + 'px'; b.style.top = y + 'px'; }
(function follow() { requestAnimationFrame(follow); if (W && !$('pick').hidden) movePick(); })();
$('pick').addEventListener('click', (e) => {
  const b = e.target.closest('button'), t = W.sel; if (!b || !t) return;
  const a = b.dataset.p;
  if (P && !['turn', 'ok'].includes(a)) return;
  if (a === 'turn') { snap(); t.r = (t.r + 1) % 8; D.settle(t); W.place(W.rooms[at]); W.select(t); W.changed(); changed(); if (P) P.turned = true; draw(); } else if (a === 'cols') { open = open === 'cols' ? '' : 'cols'; pal = palOf(t.c); draw(); } else if (a === 'copy') get(t.k, t.c, t.r); else if (a === 'del') { snap(); const R = room(); R.things.splice(R.things.indexOf(t), 1); W.select(null); W.sync(at); changed(); draw(); toast('📦 Put away. It\'s still yours, in 📦 Mine.'); } else { W.select(null); open = ''; if (P?.turned) P.done = true; draw(); }
});
// Place one from 📦 storage, or buy one
function get(k, c, r) {
  if (left(k)) { add(k, c, r); return; } if (room().things.length >= D.MAX_THINGS) { toast('This room is full! Take something out first.'); return; }
  shop({ pic: shot(k, c), name: D.THINGS[k][0], items: { [k]: 1 }, then: () => add(k, c, r) });
}
function add(k, c, r) {
  const R = room(); if (R.things.length >= D.MAX_THINGS) { toast('This room is full! Take something out first.'); return; } snap(); let t;
  if (D.isWall(k)) t = { k, ...D.freeWall(R, k, W.shownWalls()), c: c ?? D.THINGS[k][5] }; else { t = { k, ...D.freeSpot(R, k), c: c ?? D.THINGS[k][5] }; if (r != null) t.r = r; t = { k: t.k, x: t.x, z: t.z, r: t.r, c: t.c }; }
  D.settle(t); R.things.push(t); W.select(null); W.sync(at); W.select(t); open = ''; changed(); if (P) P.added = t; draw();
}

// ---- touching the 3D view ----
const cv = $('cv'), fingers = new Map(); let drag = null, pinch = 0;
addEventListener('pointerdown', () => W?.wake(), true);
cv.addEventListener('pointerdown', (e) => {
  if (!W || mode === 'start') return; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ } fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { drag = null; const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); return; }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, t: null };
  if (mode === 'room' && !look()) { const p = W.pick(e.clientX, e.clientY), sel = W.sel; let t = p?.thing || null; if (t && t !== sel && D.isFlat(t.k) && !sel) { drag.maybe = t; t = null; } if (t) { drag.t = t; drag.off = null; } }
});
cv.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) W.zoom(pinch / d); pinch = d; return; } if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return;
  if (!drag.moved) { drag.moved = true; if (drag.t) { snap(); if (W.sel !== drag.t) W.select(drag.t); open = ''; pickBox(); $('pick').style.opacity = 0.25; } }
  if (drag.t) {
    const t = drag.t, y = D.standing(room(), t);
    if (D.isWall(t.k)) { const s = W.wallAt(e.clientX, e.clientY); if (s) { if (!drag.off) { const o = W.wallAt(drag.x, drag.y); drag.off = o ? [t.x - o.x, t.y - o.y] : [0, 0]; } if (s.w !== t.w) drag.off = [0, 0]; t.w = s.w; t.x = Math.round((s.x + drag.off[0]) * 10) / 10; t.y = Math.round((s.y + drag.off[1]) * 20) / 20; } } else { const g = W.floorAt(e.clientX, e.clientY, y); if (g) { if (!drag.off) { const o = W.floorAt(drag.x, drag.y, y); drag.off = o ? [t.x - o.x, t.z - o.z] : [0, 0]; } t.x = Math.round((g.x + drag.off[0]) * 10) / 10; t.z = Math.round((g.z + drag.off[1]) * 10) / 10; } }
    D.settle(t); W.place(W.rooms[at]); W.changed();
  } else W.orbit(e.clientX - drag.lx, e.clientY - drag.ly); drag.lx = e.clientX; drag.ly = e.clientY;
});
const lift = (e, tap) => {
  if (!fingers.delete(e.pointerId)) return; pinch = 0; const d = drag; if (fingers.size) return; drag = null; $('pick').style.opacity = ''; if (!d) return;
  if (d.moved) { if (d.t) { changed(); draw(); } return; } if (!tap) return; const p = W.pick(e.clientX, e.clientY);
  if (mode === 'house') { if (p?.slot != null) addRoom(p.slot); else if (p?.room >= 0 && !P) toRoom(p.room); } else if (mode === 'room' && !look() && !P) { const t = d.t || d.maybe || null; W.select(t === W.sel ? null : t); open = ''; draw(); } else if (mode === 'walk' && p?.floor) { const [ox, oz] = W.origin(room().at); W.look.to = { x: Math.max(-2.6, Math.min(2.6, p.floor.x - ox)), z: Math.max(-2.6, Math.min(2.6, p.floor.z - oz)) }; W.dirty = 2; }
};
cv.addEventListener('pointerup', (e) => lift(e, true)); cv.addEventListener('pointercancel', (e) => lift(e, false));
cv.addEventListener('wheel', (e) => { e.preventDefault(); W?.zoom(1 + Math.sign(e.deltaY) * 0.08); }, { passive: false });
addEventListener('keydown', (e) => { if (!W || $('dlg').open || mode === 'start' || look()) return; const t = W.sel; if (!t) return; if (e.key === 'Escape') { W.select(null); draw(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && !P) $('pick').querySelector('[data-p=del]')?.click(); });

// ---- rooms ----
const CARDS = (list) => `<div class="grid">${list}</div>`;
function addRoom(slot) {
  if (look()) return; if (P) { pickType(['bedroom'], (t) => { pickTheme((k) => make(slot, D.makeRoom(slot, t, k))); }); return; }
  if (!S.own.started && !H.rooms.length) { firstRoom(slot); return; }
  const go = () => pickType(Object.keys(D.ROOMS), (t) => make(slot, { ...D.emptyRoom(slot, t, 'cozy') }));
  if (H.rooms.length < S.own.rooms) go(); else if (S.own.rooms >= M.mostRooms(S.own)) toast('That\'s as many rooms as a house can have!'); else shop({ pic: '<div style="font-size:60px;line-height:1.1">🧱🏠</div>', name: 'Build another room', text: 'You choose what kind next. It starts empty, and you can fill it with your things.', items: { room: 1 }, then: go });
}
function pickType(types, then) { ask(`<h2>What kind of room?</h2>${CARDS(types.map((t) => `<button data-v="${t}"><span>${D.ROOMS[t].icon}</span>${D.ROOMS[t].name}</button>`).join(''))}${P ? '' : '<button class="w" data-v="">Not now</button>'}`, (t) => { if (t) { setTimeout(() => then(t)); } }); tip(); }
const dark = (x) => [4, 11, D.colorNo('Midnight glitter'), D.colorNo('Royal blue')].includes(x.wall[1]);
function pickTheme(then, note = () => '', text = 'Your room starts with furniture. You can change all of it!') { ask(`<h2>Pick a theme</h2><p>${text}</p>${CARDS(Object.entries(D.THEMES).map(([k, x]) => `<button data-v="${k}" style="background:${D.COLORS[x.wall[1]][1]}${dark(x) ? ';color:#fff' : ''}"><span>${x.icon}</span>${x.name}${note(k)}</button>`).join(''))}${P ? '' : '<button class="w" data-v="">Never mind</button>'}`, (k) => { if (k) setTimeout(() => then(k)); }); tip(); }
// 🎁 the first room is free, with a few things in it
function firstRoom(slot = 4) {
  ask(`<h2>🎁 Your first room is free!</h2><p>It comes with a few things to begin with. Which one?</p>${CARDS(Object.keys(M.STARTERS).map((t) => `<button data-v="${t}"><span>${D.ROOMS[t].icon}</span>${D.ROOMS[t].name}</button>`).join(''))}<button class="w" data-v="">Not now</button>`, (t) => {
    if (!t) return; sb.rpc('my_house_start', { p_type: t }).then(({ data, error }) => { if (error) { toast('That didn\'t work. Try again in a moment.'); return; } S.own = data.own; make(slot, M.starterRoom(slot, t, D.wallY)); toast(`Welcome home! You have ${B(purse())} to spend.`); });
  });
}
function make(slot, room) { undo = []; H.rooms.push(room); W.setHouse(H); changed(); toRoom(H.rooms.length - 1); window.jgUsage?.start(); }
// ✨ the whole look of a theme at once: uses what's in 📦 storage and in this room, and buys the rest
function finish() {
  const R = room(), rest = { ...H, rooms: H.rooms.filter((x) => x !== R) }, all = Object.fromEntries(Object.keys(D.THEMES).map((k) => { const x = D.makeRoom(R.at, R.type, k); return [k, { x, ...M.missing(x, S.own, rest) }]; }));
  pickTheme((k) => {
    const { x, items, cost } = all[k], go = () => { snap(); H.rooms[at] = x; W.select(null); W.rebuild(at); changed(); draw(); }, n = Object.entries(items).filter(([i]) => !i.includes(':')).reduce((a, [, c]) => a + c, 0), p = Object.keys(items).filter((i) => i.includes(':')).length;
    if (!Object.keys(items).length) go(); else shop({ pic: `<div style="font-size:60px;line-height:1.1">${D.THEMES[k].icon}</div>`, name: `${D.THEMES[k].name} ${D.ROOMS[R.type].name.toLowerCase()}`, text: `${n} new thing${n === 1 ? '' : 's'}${p ? ` and ${p} paint${p === 1 ? '' : 's'}, wallpaper or floors` : ''}. Anything in the room now goes to 📦 Mine.`, items, then: go });
  }, (k) => `<b class="tg ${all[k].cost > purse() ? 'far' : ''}">${B(all[k].cost)}</b>`, 'Buy everything for a whole look at once. Things you already have aren\'t charged again.');
}
const ACT = {
  menu: () => { if (P) coach.exit(); else if (CODE || VISIT) location.href = './'; else { tour = false; H = S.house; send(); openStart(); } }, back: () => (mode === 'walk' ? (mode = 'room', W.go('room', at), draw()) : P ? null : toHouse()), walk: toWalk,
  night: () => { night = !night; W.setNight(night); draw(); },
  undo: () => { if (!undo.length) return; const h = JSON.parse(undo.pop()); H.rooms[at] = h.rooms[at]; W.house = H; W.select(null); W.rebuild(at); changed(); draw(); },
  room: () => { const R = room(); ask(`<h2>${D.ROOMS[R.type].icon} ${D.ROOMS[R.type].name}</h2><button class="w" data-v="theme">✨ Finish it with a theme</button><button class="w" data-v="type">🔁 Change what kind of room it is</button><button class="w" data-v="empty">📦 Put everything away</button><button class="w" data-v="del">🧹 Clear this spot</button><button class="w big" data-v="x">Keep decorating</button>`, (v) => {
    if (v === 'empty') { snap(); R.things = []; W.select(null); W.sync(at); changed(); draw(); toast('All put away in 📦 Mine. Tap ↩️ to undo.'); } if (v === 'theme') setTimeout(finish);
    if (v === 'type') setTimeout(() => pickType(Object.keys(D.ROOMS).filter((t) => !D.ROOMS[t].open || !D.holdsUp(H, R.at)), (t) => { snap(); R.type = t; if (D.ROOMS[t].open) { R.floor = D.ROOMS[t].floor ?? 10; R.things = R.things.filter((x) => !D.isWall(x.k)); } W.select(null); W.rebuild(at); changed(); draw(); }));
    if ((v === 'del') && D.holdsUp(H, R.at)) { toast('There\'s a room on top of this one. Clear that one first.'); return; }
    if (v === 'del') setTimeout(() => ask(`<h2>Clear this spot?</h2><p>Everything in the room goes to 📦 Mine, and you can build a room here or somewhere else for free.</p><button class="w big" data-v="n">Keep it</button><button class="w" data-v="y">🧹 Clear it</button>`, (y) => { if (y === 'y') { const l = D.level(R.at); H.rooms.splice(at, 1); at = -1; undo = []; changed(); toHouse(l); } }));
  }); },
  purse: () => purseBox(), friends: () => friends(),
  heart: async () => { const on = !guest.mine; guest.mine = on; guest.hearts += on ? 1 : -1; draw(); const { data, error } = await sb.rpc('my_house_heart', { p: VISIT, p_on: on }); if (error) { guest.mine = !on; guest.hearts -= on ? 1 : -1; toast('That didn\'t work. Try again.'); } else guest.hearts = data; draw(); },
  rename: () => { const n = [...H.name]; const show = () => ask(`<h2>Name your house</h2><p style="font-size:30px;font-weight:700;text-align:center;margin:14px 0">${D.NAMES[0][n[0]]} ${D.NAMES[1][n[1]]}</p><div class="row"><button class="w" data-v="a">🎲 First word</button><button class="w" data-v="b">🎲 Last word</button></div><p style="margin-top:16px;font-weight:600">Outside color</p><div class="things" style="flex-wrap:wrap;padding:0">${D.OUTS.map((c, i) => `<button class="sw" data-v="o${i}" style="background:${c}" ${pressed(H.out === i)} aria-label="Color ${i + 1}"></button>`).join('')}</div><button class="w big" data-v="ok">👍 Done</button>`, (v) => { if (v === 'a') n[0] = (n[0] + 1) % D.NAMES[0].length; else if (v === 'b') n[1] = (n[1] + 1) % D.NAMES[1].length; else if (v[0] === 'o' && v !== 'ok') { H.out = +v.slice(1); W.outMat.color.set(D.OUTS[H.out]); W.dirty = 2; } H.name = [...n]; changed(); if (v === 'ok') { draw(); return undefined; } show(); return 'stay'; }); show(); },
  share: () => share(),
};
for (const id of ['top', 'side']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !(P && !['menu', 'night'].includes(b.dataset.a))) ACT[b.dataset.a](); });
$('bar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.fl) { goFloor(+d.fl); return; }
  if (d.pal) { if (d.pal === 'ok') open = ''; else pal = d.pal; draw(); return; }
  if (d.c) { const t = W.sel; if (!t) return; const c = +d.c, was = t.c, set = (x) => { t.c = x; W.sync(at); }; if (P || M.colorOk(own(), t.k, c)) { snap(); set(c); changed(); draw(); return; }
    const before = JSON.stringify(H); set(c); shop({ pic: shot(t.k, c), name: `${D.COLORS[c][0]} paint`, text: 'Yours to use on anything, as many times as you like.', items: { [`color:${c}`]: 1 }, then: () => { undo.push(before); changed(); draw(); }, no: () => { set(was); draw(); } }); return; }
  if (d.tab) { if (P) return; tab = d.tab; pal = d.tab === 'paint' ? palOf(room().wall[1]) : ''; W.select(null); draw(); } else if (d.add) { if (P && (P.added || d.add !== 'armchair')) return; P ? add(d.add) : get(d.add); } else if (d.floor || d.pat || d.wc) {
    const R = room(), was = [R.wall[0], R.wall[1], R.floor], set = ([p, c, f]) => { R.wall = [p, c]; R.floor = f; W.rebuild(at); }, to = [d.pat || was[0], d.wc ? +d.wc : was[1], d.floor ? +d.floor : was[2]], item = d.pat ? `wall:${d.pat}` : d.wc ? `color:${d.wc}` : `floor:${d.floor}`;
    if (free(item)) { snap(); set(to); changed(); draw(); return; } const before = JSON.stringify(H); set(to);   // see it first, then decide
    shop({ name: d.pat ? `${d.pat[0].toUpperCase() + d.pat.slice(1)} wallpaper` : d.wc ? `${D.COLORS[+d.wc][0]} paint` : D.FLOORS[+d.floor][1], text: 'Yours to use in every room, as many times as you like.', items: { [item]: 1 }, then: () => { undo.push(before); changed(); draw(); }, no: () => { set(was); draw(); } });
  }
});

// ---- 🔑 accounts and 🔗 sharing ----
function login(why, then) {
  const d = ask(`<h2>🔑 Sign in</h2><p>${why} Use your James Games name and PIN.</p><input id="nm" placeholder="Name" maxlength="20" autocomplete="username" autocapitalize="words" aria-label="Name"><input id="pn" type="password" inputmode="numeric" placeholder="PIN" autocomplete="current-password" aria-label="PIN"><p id="er" style="color:#b3261e;font-weight:600"></p><button class="w big" data-v="in">Sign in</button><button class="w" data-v="new">✨ Make a new account</button><button class="w" data-v="x">Not now</button>`, (v) => {
    if (v === 'x') return undefined; $('er').textContent = 'One moment…';
    signIn($('nm').value, $('pn').value, v === 'new').then(async () => { d.close(); toast(`Hi, ${account.user.name}!`); await connect(); if (mode === 'start') openStart(); then?.(); }).catch((e) => { if ($('er')) $('er').textContent = e.message; }); return 'stay';
  });
}
// ---- 👥 friends' houses ----
async function friends() {
  if (!account.user) { login('Your friends list goes with your account.', friends); return; } ask('<h2>👥 Friends\' houses</h2><p>⏳ One moment…</p>');
  const { data, error } = await sb.rpc('my_house_friends'); if (!$('dlg').open) return; if (error) { $('dlg').close(); toast('Couldn\'t get them just now. Try again.'); return; }
  const e = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), nm = (h) => { const x = D.clean({ rooms: [], name: h.house, out: h.out }); return [D.houseName(x), D.OUTS[x.out]]; };
  ask(`<h2>👥 Friends' houses</h2>${data.length ? data.map((h) => `<a class="fr" href="?visit=${e(h.id)}"><i style="background:${nm(h)[1]}">🏡</i><span><b>${e(h.name)}</b>${nm(h)[0]} · ${h.rooms === 1 ? '1 room' : `${h.rooms} rooms`}${h.up ? ', 2 floors' : ''}</span><em>${h.mine ? '❤️' : '🤍'} ${h.hearts}</em></a>`).join('') : '<p>None of your friends has a house yet. Tell them to build one!</p><a class="w" href="../#friends">👥 Add friends</a>'}<label class="sw2"><input type="checkbox" id="vis" ${S.own?.visits === false ? '' : 'checked'}><span>Friends can visit my house<small>${S.own?.hearts ? `❤️ ${S.own.hearts} so far` : 'They can look, but not change anything'}</small></span></label><button class="w big" data-v="x">Done</button>`);
  $('vis').onchange = async (x) => { const on = x.target.checked, { error: er } = await sb.rpc('my_house_open', { p: on }); if (er) { x.target.checked = !on; toast('That didn\'t work. Try again.'); } else { S.own.visits = on; local(); toast(on ? 'Friends can visit!' : 'Only you can see your house now.'); } };
}
async function share() {
  if (!H.rooms.length) { toast('Add a room first, then share your house!'); return; }
  if (!account.user) { login('Sharing needs an account, so your house has somewhere to live.', () => { if (!$('dlg').open) share(); }); return; }
  toast('Getting your link…'); if (S.owner !== account.user.id) await connect(); await send(); if ($('dlg').open) return; if (S.dirty) { toast('Couldn\'t save just now. Check your internet and try again.'); return; }
  let code = S.code; try { if (!code) { const { data, error } = await sb.rpc('dream_house_share', { p_on: true }); if (error || !data) throw error || new Error('no code'); code = S.code = data; local(); } } catch (e) { toast('Couldn\'t get a link. Try again in a moment.'); return; }
  const url = `${location.origin}${location.pathname}?house=${encodeURIComponent(code)}`; $('toast').hidden = true;
  ask(`<h2>🔗 Share your house</h2><p>Anyone with this link can look around ${D.houseName(H)}. They can't change it, and it doesn't show your name.</p><div class="link">${url}</div>${navigator.share ? '<button class="w big" data-v="send">📤 Send it</button><button class="w" data-v="copy">📋 Copy the link</button>' : '<button class="w big" data-v="copy">📋 Copy the link</button>'}<button class="w" data-v="off">🚫 Stop sharing</button><button class="w" data-v="x">Close</button>`, (v) => {
    if (v === 'send') { navigator.share({ title: 'My House', text: 'Come look at the house I built!', url }).catch(() => {}); return 'stay'; } if (v === 'copy') { navigator.clipboard.writeText(url).then(() => toast('Copied!'), () => toast('Press and hold the link to copy it.')); return 'stay'; }
    if (v === 'off') sb.rpc('dream_house_share', { p_on: false }).then(({ error }) => { if (error) { toast('That didn\'t work. Try again.'); return; } S.code = null; local(); toast('Sharing is off. The old link won\'t work any more.'); }); return undefined;
  });
}

// ---- start ----
function openStart() {
  mode = 'start'; W.select(null); const demo = !H?.rooms.length, me = account.user, old = !me && !S.owner && S.house?.rooms.length; W.level = D.hasUpstairs(demo ? DEMO : H) ? 1 : 0; W.setHouse(demo ? DEMO : H, false); W.go('house'); draw(); $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><h1>My House</h1><p>Play games to earn <b>🧱 Bricks</b>, then spend them on a house that's all yours!</p>${me ? `<button class="big" data-s="go">${demo ? '▶️ Build my house' : `▶️ ${D.houseName(H)}`}</button><div class="two"><button data-s="purse">${B(purse())}</button><button data-s="friends">👥 Friends</button></div>` : `${old ? `<p class="note">🏡 Your ${D.houseName(S.house)} is safe. Sign in to bring it along.</p>` : ''}<button class="big" data-s="in">✨ Sign in to build</button><button data-s="tour">👀 Look around a house</button>`}<button data-s="how">❓ How it works</button><button class="learn" data-s="learn">🎓 Learn to build</button><a class="ic" style="margin-top:12px;font-size:18px;box-shadow:none" href="../">🏠 All games</a></div>`;
}
$('start').addEventListener('click', (e) => {
  const a = e.target.closest('[data-s]')?.dataset.s; if (!a) return;
  if (a === 'go') { if (!mine()) { toast('Getting your house…'); connect().then(() => { if (mine()) enter(); }); return; } enter(); } if (a === 'in') login('Your Bricks and your house go with your account.', () => { if (mine() && !$('dlg').open) enter(); }); if (a === 'tour') { tour = true; H = DEMO; toHouse(1); } if (a === 'purse') purseBox(); if (a === 'friends') friends(); if (a === 'learn') practice();
  if (a === 'how') ask('<h2>❓ How it works</h2><ol><li>Play games on James Games to earn <b>🧱 Bricks</b>. Winning, new medals and the daily puzzles pay the most.</li><li>Your <b>first room is free</b>, with a few things in it. More rooms cost Bricks, and once you have all 9 you can add a whole <b>second floor</b>.</li><li>Tap a room to go in. Tap something on the shelf to buy it. <b>Drag</b> it anywhere, or tap it to turn it, color it or put it away.</li><li>Things you put away stay yours, in <b>📦 Mine</b>. Paint, wallpaper and floors are bought once and work everywhere.</li><li>Tap <b>👥</b> to visit your friends and leave a ❤️.</li></ol><p>Bricks can only be earned, never bought with money.</p><button class="w big" data-v="x">👍 Got it</button>');
});
function enter() { if (!H) { H = S.house = D.newHouse(); } toHouse(0); if (!H.rooms.length && !S.own.started) firstRoom(); }
const DEMO = { v: 1, name: [0, 0], out: 0, rooms: [[0, 'kids', 'candy'], [1, 'bedroom', 'ocean'], [2, 'bathroom', 'modern'], [3, 'kitchen', 'ocean'], [4, 'living', 'cozy'], [5, 'dining', 'royal'], [6, 'yard', 'cozy'], [7, 'play', 'space'], [8, 'study', 'jungle'], [10, 'music', 'disco'], [11, 'glam', 'glam'], [12, 'sweets', 'candy'], [13, 'arcade', 'space'], [9, 'yard', 'cozy']].map(([a, t, k]) => D.makeRoom(a, t, k)) };

// ---- 🎓 Learn to play ----
function practice() { coach ||= new window.JGCoach({ name: '🏡 My House', avoid: '#pick, #bar', onExit: endPractice }); P = { seen: 0 }; H = { ...D.newHouse(), rooms: [] }; toHouse(); }
function endPractice() { P = null; H = S.house; coach.close(); if ($('dlg').open) $('dlg').close(); openStart(); }
function tip() {
  if (!P) return; const w = innerWidth < 900 ? 'bottom' : undefined, dl = $('dlg').open;
  if (dl) { coach.hidePoint(); const b = coach.box; if (b) b.style.visibility = 'hidden'; return; } if (coach.box) coach.box.style.visibility = '';
  if (mode === 'house') coach.show({ where: w, step: '1/4', title: 'Add a room', body: '<p>Every <b>➕</b> is a spot for a room. Tap one! Then pick the bedroom and any theme you like.</p>' });
  else if (!P.added) coach.show({ where: w, step: '2/4', title: 'Everything is free in practice!', body: '<p>Now add something. Tap the <b>armchair</b> on the shelf.</p>', point: '[data-add=armchair]' });
  else if (!P.turned) coach.show({ where: w, step: '3/4', title: 'Move it and turn it', body: '<p><b>Drag</b> the chair anywhere you like. Then tap <b>🔄</b> to turn it.</p>', point: '[data-p=turn]' });
  else if (!P.done) coach.show({ where: w, step: '4/4', title: 'All set?', body: '<p>Keep turning if you like. Tap <b>✅</b> when it\'s just right.</p>', point: '[data-p=ok]' });
  else coach.done({ title: '🎉 You\'re a decorator!', body: '<p>In your own house, things cost <b>🧱 Bricks</b>. Play games to earn them! Your first room is free.</p>', buttons: [['▶️ Build my house', () => { endPractice(); $('start').querySelector('[data-s=go],[data-s=in]')?.click(); }], ['🔁 Practice again', () => { coach.close(); practice(); }]] });
}
$('dlg').addEventListener('close', () => { if (P) tip(); });

// ---- go! ----
try { W = new World(cv); } catch (e) { console.warn(e); $('start').hidden = false; $('start').innerHTML = '<div class="card"><h1>My House</h1><p>This device can\'t show 3D pictures right now. Close some other tabs and try again, or use a different device.</p><a class="ic" href="../">🏠 All games</a></div>'; throw e; }
if (CODE || VISIT) {
  H = null; $('bar').innerHTML = '<p class="hint">Opening the house…</p>'; W.setHouse({ ...DEMO, rooms: [] }, false);
  (VISIT ? verify().catch(() => {}).then(() => sb.rpc('my_house_visit', { p: VISIT })) : Promise.resolve(sb?.rpc('dream_house_view', { p_code: CODE }))).then((r) => { if (r?.error) throw r.error; H = D.clean(VISIT ? r?.data?.house : r?.data); if (!H) throw new Error('none'); if (VISIT) guest = { name: r.data.name, hearts: r.data.hearts, mine: r.data.mine }; toHouse(1); }).catch((e) => { const off = e.message !== 'none'; $('bar').innerHTML = ''; ask(`<h2>${off ? 'Couldn\'t open this house' : VISIT ? 'You can\'t visit this house' : 'This house isn\'t shared any more'}</h2><p>${off ? 'Check your internet, then try again.' : VISIT ? 'Only friends can visit, and only if they let visitors in.' : 'Ask the person who sent it for a new link.'}</p>${off ? '<button class="w big" data-v="r">🔄 Try again</button>' : ''}<button class="w" data-v="own">🏡 My own house</button>`, (v) => { location.href = v === 'r' ? location.href : './'; }); });
} else { H = S.house; openStart(); verify().then(() => { if (mode === 'start') openStart(); return connect(); }).catch(() => {}); }
export { W, D, M };
