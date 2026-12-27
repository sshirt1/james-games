// 🏡 Dream House: the screens and the saving. Rooms and rules: data.js. Furniture: models.js. The 3D view: world.js.
import * as D from './data.js';
import { World, thumb } from './world.js';
import { account, signIn, verify, supabaseClient as sb } from '../pinochle/js/account.js';
const $ = (id) => document.getElementById(id), KEY = 'dreamHouse.v1', q = new URLSearchParams(location.search), CODE = q.get('house');
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
let W = null, H = null, P = null, coach = null, at = -1, mode = 'start', tab = 'sit', undo = [], open = '', night = false;
// what's saved: { house, owner: account id or null, rev: the account's version this came from, dirty: changed since then, code }
let S = { house: null, owner: null, rev: 0, dirty: false, code: null, ...(read() || {}) };
S.house = D.clean(S.house);
let saveT = 0, sending = null;
const local = () => { if (!P && !CODE) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
function changed() { if (P || CODE) return; S.house = H; S.dirty = true; local(); clearTimeout(saveT); saveT = setTimeout(send, 2500); }
async function send() {
  clearTimeout(saveT); if (P || CODE || !S.dirty || !account.user || !sb || S.owner !== account.user.id) return; if (sending) { await sending; return S.dirty ? send() : undefined; }
  const body = JSON.stringify(S.house); let done; sending = new Promise((r) => { done = r; });
  try {
    const { data, error } = await sb.rpc('dream_house_save', { p_house: JSON.parse(body), p_rev: S.rev }); if (error) throw error;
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
  if (CODE || !account.user || !sb) return;
  try {
    const { data, error } = await sb.rpc('dream_house_load'); if (error) throw error; const theirs = data && D.clean(data.house), mine = S.owner === account.user.id;
    if (!theirs) { S.owner = account.user.id; S.rev = 0; S.code = null; if (S.house) { S.dirty = true; } local(); if (S.dirty) await send(); return; }
    const had = S.house, fresh = !had || !had.rooms.length || (mine && !S.dirty); S.owner = account.user.id; S.code = data.code;
    if (fresh) { if (mine && S.rev === data.rev) return; S.house = theirs; S.rev = data.rev; S.dirty = false; local(); H = S.house; if (mode === 'start') { W.setHouse(H, false); openStart(); } else { undo = []; toHouse(); } } else if (mine && S.rev === data.rev) send(); else { S.rev = data.rev; choose(theirs); }
  } catch (e) { console.warn('load', e); }
}

// ---- little helpers ----
let tt; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('toast').hidden = true; }, 2600); }
function ask(html, then) { const d = $('dlg'); d.innerHTML = html; d.oncancel = null; d.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; if (then?.(b.dataset.v) !== 'stay') d.close(); }; if (!d.open) d.showModal(); return d; }
const room = () => H.rooms[at];
const snap = () => { undo.push(JSON.stringify(H)); if (undo.length > 40) undo.shift(); };
const pressed = (b) => `aria-pressed="${!!b}"`;

// ---- screens ----
function toHouse() { mode = 'house'; at = -1; open = ''; W.setHouse(H, !CODE); W.go('house'); draw(); }
function toRoom(i) { mode = 'room'; at = i; open = ''; tab = D.ROOMS[room().type].open ? 'yard' : { bedroom: 'sleep', kitchen: 'cook', bathroom: 'wash', play: 'play', kids: 'play', dining: 'table', study: 'store', party: 'pets' }[room().type] || 'sit'; if (P) tab = 'sit'; W.go('room', i); draw(); }
function toWalk() { mode = 'walk'; W.go('walk', at); draw(); if (!P) toast('Drag to look around. Tap the floor to walk.'); }
function draw() {
  $('start').hidden = mode !== 'start'; document.body.classList.toggle('prac', !!P); const R = at >= 0 && H.rooms[at];
  $('top').innerHTML = mode === 'start' ? '' : `<a class="ic" href="../" aria-label="All games">🏠</a>${CODE ? '' : '<button class="ic" data-a="menu" aria-label="Start screen">☰</button>'}${mode !== 'house' ? `<button class="ic" data-a="back" style="font-weight:700;font-size:18px">⬅️ ${mode === 'walk' ? 'Out' : 'House'}</button>` : ''}
    <${mode === 'house' && !CODE && !P ? 'button data-a="rename"' : 'div'} class="name">${R ? D.ROOMS[R.type].name : D.houseName(H)}</${mode === 'house' && !CODE && !P ? 'button' : 'div'}><span class="sp"></span>${mode === 'house' && !CODE && !P ? '<button class="ic" data-a="share" style="font-size:18px;font-weight:700">🔗 Share</button>' : ''}`;
  $('side').innerHTML = mode === 'start' ? '' : `<button class="ic" data-a="night" aria-label="${night ? 'Day' : 'Night'}">${night ? '☀️' : '🌙'}</button>${mode === 'room' ? '<button class="ic" data-a="walk" aria-label="Walk inside">🚶</button>' : ''}${mode === 'room' && !CODE && !P ? `<button class="ic" data-a="undo" aria-label="Undo" ${undo.length ? '' : 'disabled style="opacity:.45"'}>↩️</button><button class="ic" data-a="room" aria-label="Room options">⚙️</button>` : ''}${mode !== 'walk' ? '' : ''}`;
  let h = '';
  if (mode === 'house') h = `<p class="hint">${CODE ? '👀 You\'re visiting! Tap a room to look inside.' : H.rooms.length ? 'Tap a room to decorate it, or tap ➕ to add one.' : 'Tap a ➕ to add your first room!'}</p>`;
  else if (mode === 'room' && !CODE) {
    const yard = D.ROOMS[R.type].open, groups = D.GROUPS.filter(([g]) => !(yard && g === 'wall'));
    h = `<div class="tabs">${groups.map(([g, e, n]) => `<button data-tab="${g}" ${pressed(tab === g)}>${e} ${n}</button>`).join('')}${yard ? '' : `<button data-tab="paint" ${pressed(tab === 'paint')}>🎨 Wallpaper</button>`}<button data-tab="floor" ${pressed(tab === 'floor')}>🪵 Floor</button></div>`;
    if (tab === 'paint') h += `<div class="things" style="align-items:center">${D.WALLS.map((p) => `<button class="pat" data-pat="${p}" ${pressed(R.wall[0] === p)}><canvas data-p="${p}" width="140" height="80"></canvas>${p[0].toUpperCase() + p.slice(1)}</button>`).join('')}${D.COLORS.map(([n, c], i) => `<button class="sw" data-wc="${i}" style="background:${c}" aria-label="${n}" ${pressed(R.wall[1] === i)}></button>`).join('')}</div>`;
    else if (tab === 'floor') h += `<div class="things">${D.FLOORS.map(([k, n], i) => `<button data-floor="${i}" ${pressed(R.floor === i)}><span class="ph" style="border-radius:12px;background:${FLOORCSS[k]}"></span>${n}</button>`).join('')}</div>`;
    else h += `<div class="things">${Object.keys(D.THINGS).filter((k) => D.THINGS[k][1] === tab).map((k) => `<button data-add="${k}"><span class="ph" data-th="${k}"></span>${D.THINGS[k][0]}</button>`).join('')}</div>`;
  } else if (mode === 'room') h = '<p class="hint">👀 Just looking! Tap 🚶 to walk around inside.</p>';
  const old = $('bar').querySelector('.things')?.scrollLeft || 0, oldT = $('bar').querySelector('.tabs')?.scrollLeft || 0, keep = $('bar').dataset.t === mode + at + tab; $('bar').innerHTML = h; $('bar').dataset.t = mode + at + tab; const ts = $('bar').querySelector('.tabs'); if (ts) { ts.scrollLeft = oldT; if (!keep) ts.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } if (keep) { const x = $('bar').querySelector('.things'); if (x) x.scrollLeft = old; }
  for (const c of $('bar').querySelectorAll('canvas[data-p]')) pattern(c, D.COLORS[R.wall[1]][1]); thumbs(); pickBox(); tip();
}
const FLOORCSS = { oak: 'repeating-linear-gradient(0deg,#c99a63 0 15px,#a97a45 15px 17px)', dark: 'repeating-linear-gradient(0deg,#6b452b 0 15px,#46291a 15px 17px)', white: 'repeating-linear-gradient(0deg,#e9e3d8 0 15px,#c4baa8 15px 17px)', zigzag: 'repeating-linear-gradient(45deg,#cda06b 0 10px,#b07f49 10px 20px)', tile: 'repeating-conic-gradient(#fff 0 25%,#edf0f2 0 50%) 0 0/28px 28px', check: 'repeating-conic-gradient(#34373f 0 25%,#f6f4ef 0 50%) 0 0/36px 36px', marble: 'linear-gradient(130deg,#fff 20%,#dcdadd 34%,#fbfaf8 40%,#e6e3e4 66%,#fff 72%)', carpet: '#dfd3c1', blue: '#5a83b8', pinkc: '#ecabc4', grass: '#79ad58', sand: '#ecd6a4', stone: 'radial-gradient(circle at 25% 25%,#cbc6bb 0 28%,transparent 30%) 0 0/36px 36px,#79ad58', space: 'radial-gradient(circle at 40% 40%,#70728a 0 22%,transparent 24%) 0 0/34px 34px,#8b8d9b' };
function pattern(c, col) { const g = c.getContext('2d'), p = c.dataset.p; g.fillStyle = col; g.fillRect(0, 0, 140, 80); g.fillStyle = 'rgba(255,255,255,.45)'; if (p === 'stripes') for (let x = 0; x < 140; x += 28) g.fillRect(x, 0, 14, 80); if (p === 'dots') for (let i = 0; i < 28; i++) { g.beginPath(); g.arc((i % 7) * 22 + (i / 7 & 1 ? 11 : 0) + 6, Math.floor(i / 7) * 22 + 8, 5, 0, 7); g.fill(); } if (p === 'stars') { g.font = '22px sans-serif'; for (let i = 0; i < 9; i++) g.fillText('★', (i * 47) % 125, 24 + (i * 31) % 54); } if (p === 'panels') for (let x = 0; x < 140; x += 18) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 0, 2, 80); } if (p === 'bricks') for (let y = 0; y < 5; y++) { g.fillRect(0, y * 16, 140, 2); for (let x = 0; x < 5; x++) g.fillRect(x * 34 + (y % 2 ? 17 : 0), y * 16, 2, 16); } if (p === 'tiles') { for (let i = 0; i < 8; i++) { g.fillRect(i * 20, 0, 2, 80); g.fillRect(0, i * 20, 140, 2); } } if (p === 'leaves') { g.fillStyle = 'rgba(20,70,20,.35)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse((i * 37) % 140, (i * 23) % 80, 14, 6, i, 0, 7); g.fill(); } } }
// draw the furniture pictures a few at a time, so opening a tab never waits
let thT = 0; function thumbs() { clearTimeout(thT); const next = () => { const e = $('bar').querySelector('[data-th]'); if (!e) return; const k = e.dataset.th, i = new Image(); i.alt = ''; i.src = thumb(k, D.THINGS[k][5]); e.replaceWith(i); thT = setTimeout(next, 4); }; next(); }

// ---- the box over the picked thing ----
function pickBox() {
  const b = $('pick'), t = W.sel; b.hidden = !t || mode !== 'room' || !!CODE; if (b.hidden) return; const wall = D.isWall(t.k);
  b.innerHTML = open === 'cols' ? `<div class="cols">${D.COLORS.map(([n, c], i) => `<button data-c="${i}" style="background:${c}" aria-label="${n}" ${pressed(t.c === i)}></button>`).join('')}</div>` : `${wall ? '' : '<button data-p="turn" aria-label="Turn it">🔄</button>'}<button data-p="cols" aria-label="Color">🎨</button><button data-p="copy" aria-label="Make another">➕</button><button class="bad" data-p="del" aria-label="Take it out">🗑️</button><button data-p="ok" aria-label="Done">✅</button>`; movePick();
}
function movePick() { const b = $('pick'), t = W.sel; if (b.hidden || !t) return; const p = W.screenOf(t); if (!p) return; const w = b.offsetWidth / 2 + 6, top = 64 + b.offsetHeight; let y = p[1] - 64; if (y < top) y = Math.min(p[1] + 90 + b.offsetHeight, $('view').clientHeight - 6); b.style.left = Math.max(w, Math.min(innerWidth - w, p[0])) + 'px'; b.style.top = y + 'px'; }
(function follow() { requestAnimationFrame(follow); if (W && !$('pick').hidden) movePick(); })();
$('pick').addEventListener('click', (e) => {
  const b = e.target.closest('button'), t = W.sel; if (!b || !t) return;
  if (b.dataset.c) { snap(); t.c = +b.dataset.c; open = ''; W.sync(at); changed(); draw(); return; } const a = b.dataset.p;
  if (P && !['turn', 'ok'].includes(a)) return;
  if (a === 'turn') { snap(); t.r = (t.r + 1) % 8; D.settle(t); W.place(W.rooms[at]); W.select(t); W.changed(); changed(); if (P) P.turned = true; draw(); } else if (a === 'cols') { open = 'cols'; pickBox(); } else if (a === 'copy') add(t.k, t.c, t.r); else if (a === 'del') { snap(); const R = room(); R.things.splice(R.things.indexOf(t), 1); W.select(null); W.sync(at); changed(); draw(); } else { W.select(null); open = ''; if (P?.turned) P.done = true; draw(); }
});
function add(k, c, r) {
  const R = room(); if (R.things.length >= D.MAX_THINGS) { toast('This room is full! Take something out first.'); return; } snap(); let t;
  if (D.isWall(k)) t = { k, ...D.freeWall(R, k, W.shownWalls()), c: c ?? D.THINGS[k][5] }; else { t = { k, ...D.freeSpot(R, k), c: c ?? D.THINGS[k][5] }; if (r != null) t.r = r; t = { k: t.k, x: t.x, z: t.z, r: t.r, c: t.c }; }
  D.settle(t); R.things.push(t); W.select(null); W.sync(at); W.select(t); open = ''; changed(); if (P) P.added = t; draw();
}

// ---- touching the 3D view ----
const cv = $('cv'), fingers = new Map(); let drag = null, pinch = 0;
cv.addEventListener('pointerdown', (e) => {
  if (!W || mode === 'start') return; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ } fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { drag = null; const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); return; }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, t: null };
  if (mode === 'room' && !CODE) { const p = W.pick(e.clientX, e.clientY), sel = W.sel; let t = p?.thing || null; if (t && t !== sel && D.isFlat(t.k) && !sel) { drag.maybe = t; t = null; } if (t) { drag.t = t; drag.off = null; } }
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
  if (mode === 'house') { if (p?.slot != null) addRoom(p.slot); else if (p?.room >= 0 && !P) toRoom(p.room); } else if (mode === 'room' && !CODE && !P) { const t = d.t || d.maybe || null; W.select(t === W.sel ? null : t); open = ''; draw(); } else if (mode === 'walk' && p?.floor) { const [ox, oz] = W.origin(room().at); W.look.to = { x: Math.max(-2.6, Math.min(2.6, p.floor.x - ox)), z: Math.max(-2.6, Math.min(2.6, p.floor.z - oz)) }; W.dirty = 2; }
};
cv.addEventListener('pointerup', (e) => lift(e, true)); cv.addEventListener('pointercancel', (e) => lift(e, false));
cv.addEventListener('wheel', (e) => { e.preventDefault(); W?.zoom(1 + Math.sign(e.deltaY) * 0.08); }, { passive: false });
addEventListener('keydown', (e) => { if (!W || $('dlg').open || mode === 'start' || CODE) return; const t = W.sel; if (!t) return; if (e.key === 'Escape') { W.select(null); draw(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && !P) $('pick').querySelector('[data-p=del]')?.click(); });

// ---- rooms ----
function addRoom(slot) {
  const types = P ? ['bedroom'] : Object.keys(D.ROOMS);
  ask(`<h2>What kind of room?</h2><div class="grid">${types.map((t) => `<button data-v="${t}"><span>${D.ROOMS[t].icon}</span>${D.ROOMS[t].name}</button>`).join('')}</div>${P ? '' : '<button class="w" data-v="">Not now</button>'}`, (t) => {
    if (!t) return undefined; const yard = D.ROOMS[t].open; if (yard) { make(slot, t, 'cozy', true); return undefined; }
    ask(`<h2>Pick a theme</h2><p>Your room starts with furniture. You can change all of it!</p><div class="grid">${Object.entries(D.THEMES).map(([k, x]) => `<button data-v="${k}" style="background:${D.COLORS[x.wall[1]][1]}${x.wall[1] === 4 || x.wall[1] === 11 ? ';color:#fff' : ''}"><span>${x.icon}</span>${x.name}</button>`).join('')}</div>${P ? '' : '<button class="w" data-v="empty">📦 Start with an empty room</button>'}`, (k) => { make(slot, t, k === 'empty' ? 'cozy' : k, k !== 'empty'); }); tip(); return 'stay';
  }); tip();
}
function make(slot, type, theme, full) { undo = []; H.rooms.push(full ? D.makeRoom(slot, type, theme) : D.emptyRoom(slot, type, theme)); W.setHouse(H); changed(); toRoom(H.rooms.length - 1); window.jgUsage?.start(); }
const ACT = {
  menu: () => { if (P) coach.exit(); else { send(); openStart(); } }, back: () => (mode === 'walk' ? (mode = 'room', W.go('room', at), draw()) : P ? null : toHouse()), walk: toWalk,
  night: () => { night = !night; W.setNight(night); draw(); },
  undo: () => { if (!undo.length) return; const h = JSON.parse(undo.pop()); H.rooms[at] = h.rooms[at]; W.house = H; W.select(null); W.rebuild(at); changed(); draw(); },
  room: () => { const R = room(); ask(`<h2>${D.ROOMS[R.type].icon} ${D.ROOMS[R.type].name}</h2>${D.ROOMS[R.type].open ? '' : '<button class="w" data-v="theme">✨ Start again with a theme</button>'}<button class="w" data-v="empty">📦 Take everything out</button><button class="w" data-v="del">🗑️ Remove this room</button><button class="w big" data-v="x">Keep decorating</button>`, (v) => {
    if (v === 'x') return undefined; if (v === 'empty') { snap(); R.things = []; W.select(null); W.sync(at); changed(); draw(); toast('All cleared! Tap ↩️ to undo.'); return undefined; }
    if (v === 'del') { ask(`<h2>Remove the ${D.ROOMS[R.type].name.toLowerCase()}?</h2><p>The room and everything in it will be gone. This can't be undone.</p><button class="w big" data-v="n">Keep it</button><button class="w" data-v="y">🗑️ Remove it</button>`, (y) => { if (y === 'y') { H.rooms.splice(at, 1); undo = []; changed(); toHouse(); } }); return 'stay'; }
    ask(`<h2>Pick a theme</h2><p>This changes the walls, floor and furniture. You can undo it.</p><div class="grid">${Object.entries(D.THEMES).map(([k, x]) => `<button data-v="${k}"><span>${x.icon}</span>${x.name}</button>`).join('')}</div><button class="w" data-v="">Never mind</button>`, (k) => { if (k) { snap(); H.rooms[at] = D.makeRoom(R.at, R.type, k); W.select(null); W.rebuild(at); changed(); draw(); } }); return 'stay';
  }); },
  rename: () => { const n = [...H.name]; const show = () => ask(`<h2>Name your house</h2><p style="font-size:30px;font-weight:700;text-align:center;margin:14px 0">${D.NAMES[0][n[0]]} ${D.NAMES[1][n[1]]}</p><div class="row"><button class="w" data-v="a">🎲 First word</button><button class="w" data-v="b">🎲 Last word</button></div><p style="margin-top:16px;font-weight:600">Outside color</p><div class="things" style="flex-wrap:wrap;padding:0">${D.OUTS.map((c, i) => `<button class="sw" data-v="o${i}" style="background:${c}" ${pressed(H.out === i)} aria-label="Color ${i + 1}"></button>`).join('')}</div><button class="w big" data-v="ok">👍 Done</button>`, (v) => { if (v === 'a') n[0] = (n[0] + 1) % D.NAMES[0].length; else if (v === 'b') n[1] = (n[1] + 1) % D.NAMES[1].length; else if (v[0] === 'o' && v !== 'ok') { H.out = +v.slice(1); W.outMat.color.set(D.OUTS[H.out]); W.dirty = 2; } H.name = [...n]; changed(); if (v === 'ok') { draw(); return undefined; } show(); return 'stay'; }); show(); },
  share: () => share(),
};
for (const id of ['top', 'side']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !(P && !['menu', 'night'].includes(b.dataset.a))) ACT[b.dataset.a](); });
$('bar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) { if (P) return; tab = d.tab; W.select(null); draw(); } else if (d.add) { if (P && (P.added || d.add !== 'armchair')) return; add(d.add); } else if (d.floor) { snap(); room().floor = +d.floor; W.rebuild(at); changed(); draw(); } else if (d.pat || d.wc) { snap(); const w = room().wall; if (d.pat) w[0] = d.pat; else w[1] = +d.wc; W.rebuild(at); changed(); draw(); }
});

// ---- 🔑 accounts and 🔗 sharing ----
function login(why, then) {
  const d = ask(`<h2>🔑 Sign in</h2><p>${why} Use your James Games name and PIN.</p><input id="nm" placeholder="Name" maxlength="20" autocomplete="username" autocapitalize="words" aria-label="Name"><input id="pn" type="password" inputmode="numeric" placeholder="PIN" autocomplete="current-password" aria-label="PIN"><p id="er" style="color:#b3261e;font-weight:600"></p><button class="w big" data-v="in">Sign in</button><button class="w" data-v="new">✨ Make a new account</button><button class="w" data-v="x">Not now</button>`, (v) => {
    if (v === 'x') return undefined; $('er').textContent = 'One moment…';
    signIn($('nm').value, $('pn').value, v === 'new').then(async () => { d.close(); toast(`Hi, ${account.user.name}!`); await connect(); if (mode === 'start') openStart(); then?.(); }).catch((e) => { if ($('er')) $('er').textContent = e.message; }); return 'stay';
  });
}
async function share() {
  if (!H.rooms.length) { toast('Add a room first, then share your house!'); return; }
  if (!account.user) { login('Sharing needs an account, so your house has somewhere to live.', () => { if (!$('dlg').open) share(); }); return; }
  toast('Getting your link…'); if (S.owner !== account.user.id) await connect(); await send(); if ($('dlg').open) return; if (S.dirty) { toast('Couldn\'t save just now. Check your internet and try again.'); return; }
  let code = S.code; try { if (!code) { const { data, error } = await sb.rpc('dream_house_share', { p_on: true }); if (error || !data) throw error || new Error('no code'); code = S.code = data; local(); } } catch (e) { toast('Couldn\'t get a link. Try again in a moment.'); return; }
  const url = `${location.origin}${location.pathname}?house=${encodeURIComponent(code)}`; $('toast').hidden = true;
  ask(`<h2>🔗 Share your house</h2><p>Anyone with this link can look around ${D.houseName(H)}. They can't change it, and it doesn't show your name.</p><div class="link">${url}</div>${navigator.share ? '<button class="w big" data-v="send">📤 Send it</button><button class="w" data-v="copy">📋 Copy the link</button>' : '<button class="w big" data-v="copy">📋 Copy the link</button>'}<button class="w" data-v="off">🚫 Stop sharing</button><button class="w" data-v="x">Close</button>`, (v) => {
    if (v === 'send') { navigator.share({ title: 'My dream house', text: 'Come look at my dream house!', url }).catch(() => {}); return 'stay'; } if (v === 'copy') { navigator.clipboard.writeText(url).then(() => toast('Copied!'), () => toast('Press and hold the link to copy it.')); return 'stay'; }
    if (v === 'off') sb.rpc('dream_house_share', { p_on: false }).then(({ error }) => { if (error) { toast('That didn\'t work. Try again.'); return; } S.code = null; local(); toast('Sharing is off. The old link won\'t work any more.'); }); return undefined;
  });
}

// ---- start ----
function openStart() {
  mode = 'start'; W.select(null); const demo = !H?.rooms.length; W.setHouse(demo ? DEMO : H, false); W.go('house'); draw(); $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><h1>Dream House</h1><p>Build a house, fill it with rooms, and make every one your own!</p><button class="big" data-s="go">${demo ? '▶️ Build my house' : `▶️ ${D.houseName(H)}`}</button><button data-s="how">❓ How to play</button><button class="learn" data-s="learn">🎓 Learn to play</button>${account.user ? `<p style="margin:14px 0 0">🔑 Saved for <b>${account.user.name.replace(/[&<>"]/g, '')}</b></p>` : '<button data-s="in">🔑 Sign in to save it everywhere</button>'}<a class="ic" style="margin-top:12px;font-size:18px;box-shadow:none" href="../">🏠 All games</a></div>`;
}
$('start').addEventListener('click', (e) => {
  const a = e.target.closest('[data-s]')?.dataset.s; if (!a) return;
  if (a === 'go') { if (!H) { H = S.house = D.newHouse(); changed(); } toHouse(); } if (a === 'in') login('Your house will be on every device you sign in on.'); if (a === 'learn') practice();
  if (a === 'how') ask('<h2>❓ How to play</h2><ol><li>Tap a <b>➕</b> to add a room, then pick a theme.</li><li>Tap a room to go in. <b>Drag</b> furniture to move it. Tap it to turn it, color it or take it out.</li><li>Add more from the <b>shelf</b> at the bottom.</li><li>Drag an empty spot to look around. Pinch to zoom.</li><li>Tap <b>🚶</b> to walk inside, and <b>🌙</b> for night.</li></ol><p>It saves by itself. <b>🔗 Share</b> makes a link so others can look.</p><button class="w big" data-v="x">👍 Got it</button>');
});
const DEMO = { v: 1, name: [0, 0], out: 0, rooms: [[0, 'kids', 'candy'], [1, 'bedroom', 'ocean'], [2, 'bathroom', 'modern'], [3, 'kitchen', 'ocean'], [4, 'living', 'cozy'], [5, 'dining', 'royal'], [6, 'yard', 'cozy'], [7, 'play', 'space'], [8, 'study', 'jungle']].map(([a, t, k]) => D.makeRoom(a, t, k)) };

// ---- 🎓 Learn to play ----
function practice() { coach ||= new window.JGCoach({ name: '🏡 Dream House', avoid: '#pick, #bar', onExit: endPractice }); P = { seen: 0 }; H = { ...D.newHouse(), rooms: [] }; toHouse(); }
function endPractice() { P = null; H = S.house; coach.close(); if ($('dlg').open) $('dlg').close(); openStart(); }
function tip() {
  if (!P) return; const w = innerWidth < 900 ? 'bottom' : undefined, dl = $('dlg').open;
  if (dl) { coach.hidePoint(); const b = coach.box; if (b) b.style.visibility = 'hidden'; return; } if (coach.box) coach.box.style.visibility = '';
  if (mode === 'house') coach.show({ where: w, step: '1/4', title: 'Add a room', body: '<p>Every <b>➕</b> is a spot for a room. Tap one! Then pick the bedroom and any theme you like.</p>' });
  else if (!P.added) coach.show({ where: w, step: '2/4', title: 'It\'s already furnished!', body: '<p>Now add something. Tap the <b>armchair</b> on the shelf.</p>', point: '[data-add=armchair]' });
  else if (!P.turned) coach.show({ where: w, step: '3/4', title: 'Move it and turn it', body: '<p><b>Drag</b> the chair anywhere you like. Then tap <b>🔄</b> to turn it.</p>', point: '[data-p=turn]' });
  else if (!P.done) coach.show({ where: w, step: '4/4', title: 'All set?', body: '<p>Keep turning if you like. Tap <b>✅</b> when it\'s just right.</p>', point: '[data-p=ok]' });
  else coach.done({ title: '🎉 You\'re a decorator!', body: '<p>Next, try <b>🎨 Wallpaper</b>, <b>🌙</b> night and <b>🚶</b> walking inside.</p>', buttons: [['▶️ Build my house', () => { P = null; coach.close(); H = S.house; if (!H) { H = S.house = D.newHouse(); changed(); } toHouse(); }], ['🔁 Practice again', () => { coach.close(); practice(); }]] });
}
$('dlg').addEventListener('close', () => { if (P) tip(); });

// ---- go! ----
try { W = new World(cv); } catch (e) { console.warn(e); $('start').hidden = false; $('start').innerHTML = '<div class="card"><h1>Dream House</h1><p>This device can\'t show 3D pictures right now. Close some other tabs and try again, or use a different device.</p><a class="ic" href="../">🏠 All games</a></div>'; throw e; }
if (CODE) {
  H = null; $('bar').innerHTML = '<p class="hint">Opening the house…</p>'; W.setHouse({ ...DEMO, rooms: [] }, false);
  Promise.resolve(sb?.rpc('dream_house_view', { p_code: CODE })).then((r) => { H = D.clean(r?.data); if (r?.error) throw r.error; if (!H) throw new Error('none'); toHouse(); }).catch((e) => { const off = e.message !== 'none'; $('bar').innerHTML = ''; ask(`<h2>${off ? 'Couldn\'t open this house' : 'This house isn\'t shared any more'}</h2><p>${off ? 'Check your internet, then try again.' : 'Ask the person who sent it for a new link.'}</p>${off ? '<button class="w big" data-v="r">🔄 Try again</button>' : ''}<button class="w" data-v="own">🏡 Make my own house</button>`, (v) => { location.href = v === 'r' ? location.href : './'; }); });
} else { H = S.house; openStart(); verify().then(() => { if (mode === 'start') openStart(); return connect(); }).catch(() => {}); }
export { W, D };
