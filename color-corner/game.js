// 🖍️ Color Corner: the screens. The paper is board.js, the pages pages.js, the paints paints.js, the gallery store.js.
import { GROUPS, PAGES, drawPage } from './pages.js';
import { PAINTS, TABS, swatch } from './paints.js';
import { BRUSHES, WIDTHS, ERASERS, MAX_PICS, SIZE, pack } from './engine.js';
import { Board, render } from './board.js';
import * as store from './store.js';
import { BRUSHES as LOOKS } from '../doodle-telephone/pad.js';
import { SHAPES, icon, shapesIcon } from '../pinochle/js/shapes.js';
import { learning } from './learn.js';
import { LESSON } from './lessons.js';
import { guideOf, drawRows } from './guide.js';
const $ = (id) => document.getElementById(id), esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'colorCorner.tool';
function toast(t, ms = 1900) { const e = $('toast'), d = $('dlg'); (d.open ? d : document.body).append(e); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); }
let ac = null;
function ding(f, d = .12, wait = 0) { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + wait; o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + d); v.gain.setValueAtTime(.1, t); v.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + d); } catch (e) { /* no sound */ } }

// ---- the tools, remembered on this device ----
const tool = { kind: 'drop', paint: 1, brush: 'pen', width: WIDTHS[1], rubber: ERASERS[1], shape: 'oval', inside: true, sound: () => ding(420 + Math.random() * 200) };
let tab = 'Colors', last = 'brush';
try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; if (PAINTS.has(s.paint)) tool.paint = s.paint; if (BRUSHES.includes(s.brush)) tool.brush = s.brush; if (WIDTHS.includes(s.width)) tool.width = s.width; if (typeof s.inside === 'boolean') tool.inside = s.inside; } catch (e) { /* fresh */ }
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ paint: tool.paint, brush: tool.brush, width: tool.width, inside: tool.inside })); } catch (e) { /* private mode */ } };
tab = TABS.find(([, , l]) => l.includes(tool.paint))[1];

let G = null, screen = 'menu', coach = null, step = 0;   // G: { id, pic } being colored; id null in practice
const board = new Board($('paper'), { tool, note: toast, moved: () => $('zoom').classList.toggle('go', board.z > 1), changed: () => {
  if (!G) return; if (G.id) { if (G.pic.o.length || store.get(G.id)) store.keep(G.id, G.pic); if (!G.counted && G.pic.o.length) { G.counted = 1; if (G.fresh) window.jgUsage?.start(); } } head(); tips();
} });
const nameOf = (p) => (p === 'blank' ? 'My drawing' : PAGES[p].name);
const head = () => { $('undo').disabled = !G?.pic.o.length; $('redo').disabled = !board.redone?.length; };

function draw(id, pic, fresh) {
  G = { id, pic, fresh }; $('screen').hidden = true; $('app').hidden = false; screen = 'draw'; const page = pic.p !== 'blank'; $('title').textContent = id ? nameOf(pic.p) : '🎓 Practice';
  if (fresh) tool.kind = page ? 'drop' : 'brush'; else if (page && tool.kind === 'shape') tool.kind = 'brush'; if (tool.kind === 'rub') tool.kind = 'brush';
  if (fresh && !page && tool.paint === 9) tool.paint = 0;   // a white pen on white paper looks broken
  size(); board.open(pic); bar(); head(); const s = $('paints').querySelector('.on'); s?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function size() { if (screen !== 'draw') return; const r = $('wrap').getBoundingClientRect(), n = Math.floor(Math.min(r.width, r.height)); $('paper').style.width = $('paper').style.height = n + 'px'; }
new ResizeObserver(size).observe($('wrap'));
function fresh(p) {
  if (store.mine().length >= MAX_PICS) { box(`<h2>🎨 Your gallery is full!</h2><p>It holds ${MAX_PICS} pictures. Take one down to make room for a new one.</p>`, [['🖼️ Open my gallery', gallery, 'go'], ['Not now']]); return; }
  draw(crypto.randomUUID(), { p, o: [] }, true);
}
const btn = (a, v, on, html, label, cls = '') => `<button class="tool ${on ? 'on' : ''} ${cls}" data-a="${a}" data-v="${v}" aria-pressed="${!!on}" aria-label="${label}">${html}</button>`;
function bar() {
  const page = G.pic.p !== 'blank', t = tool;
  $('tools').innerHTML = btn('kind', 'drop', t.kind === 'drop', '🪣<small>Fill</small>', 'Fill a shape') + LOOKS.map(([b, e, n]) => btn('brush', b, t.kind === 'brush' && t.brush === b, `${e}<small>${n}</small>`, n)).join('')
    + (page ? '' : btn('kind', 'shape', t.kind === 'shape', `${shapesIcon}<small>Shapes</small>`, 'Shapes')) + btn('kind', 'rub', t.kind === 'rub', '🧽<small>Erase</small>', 'Eraser');
  const dots = (list, now, a) => list.map((w, i) => btn(a, w, now === w, `<i style="width:${[8, 15, 25][i]}px;height:${[8, 15, 25][i]}px"></i>`, ['Thin', 'Medium', 'Thick'][i])).join('');
  $('opts').innerHTML = t.kind === 'drop' ? `<p>👆 Tap ${page ? 'a shape' : 'inside your lines'} to fill it with color</p>` : t.kind === 'rub' ? dots(ERASERS, t.rubber, 'rubber') + btn('wipe', '', false, '🗑️ Start over', 'Start over', 'long')
    : t.kind === 'shape' ? SHAPES.map(([k, n, d]) => btn('shape', k, t.shape === k, icon(d), n)).join('') + btn('grow', '', false, `<i style="width:${[8, 15, 25][WIDTHS.indexOf(t.width)]}px;height:${[8, 15, 25][WIDTHS.indexOf(t.width)]}px"></i>`, 'How thick')
      : dots(WIDTHS, t.width, 'width') + (page ? btn('inside', '', t.inside, `${t.inside ? '✅' : '⬜️'} Stay in lines`, 'Stay inside the lines', 'long') : '');
  $('tabs').innerHTML = TABS.map(([e, n]) => btn('tab', n, tab === n, `${e}<small>${n}</small>`, n)).join(''); paints(); 
}
let shown = '';
function paints() {
  if (shown !== tab) {
    shown = tab; $('paints').scrollLeft = 0; $('paints').innerHTML = TABS.find(([, n]) => n === tab)[2].map((n) => `<button class="sw" data-c="${n}" aria-label="${PAINTS.get(n)[0]}" title="${PAINTS.get(n)[0]}"><canvas width="92" height="92"></canvas></button>`).join('');
    for (const b of $('paints').children) swatch(b.firstChild, +b.dataset.c);
  }
  for (const b of $('paints').children) { const on = +b.dataset.c === tool.paint; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
}
$('paints').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; tool.paint = +b.dataset.c; if (tool.kind === 'rub') tool.kind = last; if (tool.kind === 'brush' && tool.brush === 'rainbow') tool.brush = 'pen'; ding(560, .07); remember(); bar(); if (step === 2) { step = 3; tips(); } };
$('side').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return; const { a, v } = b.dataset;
  if (a === 'kind') { if (v === 'rub' && tool.kind !== 'rub') last = tool.kind; tool.kind = v; } if (a === 'brush') { tool.kind = 'brush'; tool.brush = v; } if (a === 'width') tool.width = +v; if (a === 'rubber') tool.rubber = +v; if (a === 'shape') tool.shape = v;
  if (a === 'grow') tool.width = WIDTHS[(WIDTHS.indexOf(tool.width) + 1) % 3]; if (a === 'inside') tool.inside = !tool.inside; if (a === 'tab') tab = v;
  if (a === 'wipe') { if (G.pic.o.length) box('<h2>🗑️ Start over?</h2><p>This takes everything off this picture. You can’t get it back.</p>', [['Keep my picture', null, 'go'], ['🗑️ Start over', () => { G.pic.o = []; board.redone = []; board.save = null; board.replay(); board.changed(); tool.kind = last; bar(); }, 'bad']]); return; }
  remember(); bar(); tips();
});
$('undo').onclick = () => { if (board.undo()) ding(300, .08); }; $('redo').onclick = () => { if (board.redo()) ding(500, .08); };
$('zoom').onclick = () => { board.zoom(); if (board.z > 1) toast('Two fingers move the picture'); };
$('back').onclick = () => { if (!G.id) { coach?.exit?.(); return; } leave(); menu(); };
$('done').onclick = () => { if (!G.id) return; if (!G.pic.o.length) { toast('Color something first!'); return; } const id = G.id; [523, 659, 784].forEach((f, k) => ding(f, .25, k * .1)); store.sync(); card(id, true); };
addEventListener('keydown', (e) => { if (screen === 'draw' && !$('dlg').open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? board.redo() : board.undo(); } });
function leave() { G = null; step = 0; board.close(); $('app').hidden = true; $('screen').hidden = false; $('screen').scrollTop = 0; }

// ---- little pictures, drawn a few at a time so a screen opens at once ----
const thumbs = new Map(); let queue = [];
function thumb(cv, key, pic) { const had = thumbs.get(key); if (had) { put(cv, had); return; } queue.push([cv, key, pic]); if (queue.length === 1) setTimeout(work); }
const put = (cv, c) => { cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); };
function work() { const q = queue[0]; if (!q) return; const [cv, key, pic] = q; if (cv.isConnected) { const c = render(pic, 280); thumbs.set(key, c); if (thumbs.size > 120) thumbs.delete(thumbs.keys().next().value); put(cv, c); } queue.shift(); if (queue.length) setTimeout(work); }
function outlineOf(cv, page) { cv.width = cv.height = 280; const g = cv.getContext('2d'); g.scale(280 / SIZE, 280 / SIZE); drawPage(g, page, 9); }

// ---- the screens ----
const top = (t) => `<div class="hbar"><button class="ic" data-do="menu" aria-label="Back">◀️</button><h2>${t}</h2><a class="ic" href="../" aria-label="All games">🏠</a></div>`;
const SAMPLE = { p: 'butterfly', o: [['f', 25 + 100, 150, 330], ['f', 120, 650, 330], ['f', 111, 200, 640], ['f', 119, 600, 640], ['f', 2, 160, 200], ['f', 7, 640, 200], ['f', 3, 250, 480], ['f', 4, 560, 480], ['f', 8, 400, 560], ['f', 3, 400, 262], ['f', 12, 400, 180], ['f', 1, 90, 700], ['f', 3, 196, 248], ['f', 1, 604, 248]] };
const arc = (R) => pack(Array.from({ length: 25 }, (_, i) => [400 - Math.cos(i * Math.PI / 24) * R, 520 - Math.sin(i * Math.PI / 24) * R]).flat());
const DOODLE = { p: 'blank', o: [...[[1, 330], [2, 290], [3, 250], [4, 210], [5, 170], [6, 130]].map(([c, R]) => ['s', c, 38, 0, 0, arc(R)]), ['s', 4, 40, 1, 0, pack([60, 620, 200, 600, 400, 616, 600, 600, 740, 620])], ['s', 7, 26, 3, 0, pack([330, 90, 400, 70, 470, 90])]] };
function menu() {
  screen = 'menu'; const mine = store.mine(), top1 = mine[0], news = store.inbox.filter((x) => !x.seen).length;
  $('screen').innerHTML = `<div class="card"><h2>🖍️ Color Corner</h2><p>What do you want to make?</p>
    <div class="ways"><button class="way" data-do="pages"><canvas data-t="a" width="280" height="280"></canvas>Color a picture</button><button class="way" data-do="blank"><canvas data-t="b" width="280" height="280"></canvas>Blank page</button><a class="way" href="../mystery-colors/"><canvas data-t="c" width="280" height="280"></canvas>Color by number</a><button class="way" data-do="lessons"><canvas data-t="d" width="280" height="280"></canvas>Learn to draw</button></div>
    ${top1 ? `<button class="wide go" data-open="${top1.id}">▶️ Keep going: ${esc(nameOf(top1.pic.p))}</button>` : ''}
    <div class="pair"><button class="wide" data-do="gallery">🖼️ My gallery${mine.length ? ` (${mine.length})` : ''}</button><button class="wide" data-do="friends">💌 From friends${news ? `<b>${news}</b>` : ''}</button></div>
    <button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${store.user() ? '<p style="margin-bottom:0">☁️ Your pictures are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep and share your pictures</button>'}<a class="wide" href="../">🏠 All games</a></div>`;
  const c = (k) => $('screen').querySelector(`[data-t=${k}]`); thumb(c('a'), 'sample', SAMPLE); thumb(c('b'), 'doodle', DOODLE); setTimeout(() => lessonThumb(c('d')));
  const g = c('c').getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 26px Fredoka,system-ui'; for (let i = 0; i < 49; i++) { const x = i % 7, y = (i / 7) | 0, h = [[1, 1], [2, 1], [4, 1], [5, 1]].some(([a, b]) => a === x && b === y) || (y === 2 || y === 3) || (y === 4 && x > 0 && x < 6) || (y === 5 && x > 1 && x < 5) || (y === 6 && x === 3), n = h ? ((x + y) % 5 === 0 ? 3 : 1) : 2, on = (i * 7) % 5 < 3; g.fillStyle = on ? ['', '#f06595', '#a5d8ff', '#ffd43b'][n] : '#fff'; g.fillRect(x * 40, y * 40, 40, 40); g.strokeStyle = '#d9cff0'; g.strokeRect(x * 40 + .5, y * 40 + .5, 39, 39); if (!on) { g.fillStyle = '#7a6e99'; g.fillText(n, x * 40 + 20, y * 40 + 22); } }
}
function pages() {
  screen = 'pages'; $('screen').innerHTML = top('Pick a picture') + GROUPS.map(([e, n, l]) => `<div class="card"><h3>${e} ${n}</h3><div class="pics">${Object.keys(l).map((k) => `<button class="pic" data-page="${k}"><canvas data-k="${k}"></canvas><span>${PAGES[k].name}</span></button>`).join('')}</div></div>`).join('');
  for (const c of $('screen').querySelectorAll('[data-k]')) outlineOf(c, c.dataset.k); $('screen').scrollTop = 0;
}
function gallery() {
  if (G) leave(); screen = 'gallery'; const l = store.mine();
  $('screen').innerHTML = top('🖼️ My gallery') + `<div class="card">${l.length ? `<div class="pics big">${l.map((x) => `<button class="pic" data-pic="${x.id}"><canvas></canvas><span>${esc(nameOf(x.pic.p))}</span>${x.hearts?.length ? `<em>❤️ ${x.hearts.length}</em>` : x.code || x.sent ? `<em>${x.code ? '🔗' : '👥'}</em>` : ''}</button>`).join('')}</div>` : '<p>Your pictures go here by themselves. Let’s make one!</p><button class="wide go" data-do="pages">🖍️ Color a picture</button><button class="wide" data-do="blank">✏️ Blank page</button>'}
    ${store.user() ? '' : '<button class="wide" data-do="sign">🔑 Sign in to keep them on your account</button>'}</div>`;
  for (const b of $('screen').querySelectorAll('[data-pic]')) { const x = store.get(b.dataset.pic); thumb(b.firstChild, x.id + x.t, x.pic); }
}
async function friends() {
  screen = 'friends'; const l = store.inbox, paint = () => {
    if (screen !== 'friends') return; $('screen').innerHTML = top('💌 From friends') + `<div class="card">${!store.user() ? '<p>Sign in to see pictures your friends send you.</p><button class="wide go" data-do="sign">🔑 Sign in</button>' : l.length ? `<div class="pics big">${l.map((x, i) => `<button class="pic" data-got="${i}"><canvas></canvas><span>${esc(x.name)}</span>${x.seen ? (x.heart ? '<em>❤️</em>' : '') : '<em>✨ New</em>'}</button>`).join('')}</div>` : '<p>No pictures yet. When a friend sends you one, it hangs here.</p><button class="wide" data-do="addfriend">👥 My friends</button>'}</div>`;
    for (const b of $('screen').querySelectorAll('[data-got]')) { const x = l[b.dataset.got]; if (x?.pic) thumb(b.firstChild, x.id + x.at, x.pic); } };
  paint(); if (l.some((x) => x.pic === undefined)) { try { await store.sentPics(); paint(); } catch (e) { toast('Couldn’t load them. Check your internet.'); } }
}
$('screen').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.page) { const old = store.mine().find((x) => x.pic.p === d.page); if (!old) { fresh(d.page); return; } box(`<h2>${esc(PAGES[d.page].name)}</h2><p>You already have one of these. Keep going, or start a new one?</p>`, [['▶️ Keep going', () => draw(old.id, structuredClone(old.pic)), 'go'], ['✨ Start a new one', () => fresh(d.page)]]); return; }
  if (d.lesson) { learner.pick(d.lesson); return; } if (d.lkeep) { learner.resume(); return; }
  if (d.open) { const x = store.get(d.open); if (x) draw(x.id, structuredClone(x.pic)); return; } if (d.pic) { card(d.pic); return; } if (d.got) { got(store.inbox[d.got]); return; }
  if (d.do === 'sign') { if (await store.signIn('Your pictures will be on any device you sign in on.')) redraw(); return; }
  ({ menu, pages, gallery, friends, how, learn, lessons: () => learner.list(), blank: () => fresh('blank'), addfriend: async () => (await import('../pinochle/js/friends.js')).openFriends() })[d.do]?.();
};
function redraw() { if ($('dlg').open || document.getElementById('cloudLogin')) return; const y = $('screen').scrollTop; if (screen === 'menu') menu(); else if (screen === 'gallery') gallery(); else if (screen === 'friends') friends(); else if (screen === 'lessons') learner.list(); $('screen').scrollTop = y; }
function how() { box('<h2>❓ How to play</h2><p>🪣 <b>Fill</b>: pick a color, then tap a shape to fill it.</p><p>✏️ <b>Draw</b>: use a pen, marker, chalk, spray or rainbow. “Stay in lines” keeps your color in the shape you start in.</p><p>✨ Glitter, metal and more are next to the colors.</p><p>✏️ <b>Learn to draw</b>: pick a picture and draw it one part at a time. Trace the dots, copy it, or draw it on your own. 👀 shows the next part again. Then color it in!</p><p>↩️ takes back a mistake. 🔍 or two fingers looks closer.</p><p>Your picture saves by itself. Tap ✅ to share it.</p>', [['👍 Got it', null, 'go']]); }
function box(html, btns = []) {
  const d = $('dlg'); d.className = ''; document.body.append($('toast')); d.innerHTML = html + btns.map(([t, , cls = ''], k) => `<button class="wide ${cls}" data-k="${k}">${t}</button>`).join('');
  d.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k == null) return; if (btns[k][3]) btns[k][1](e.target.closest('button')); else { d.close(); btns[k][1]?.(); } }; if (!d.open) d.showModal(); d.scrollTop = 0; return d;   // [3]: the box stays open
}
$('dlg').addEventListener('close', () => { if (screen !== 'draw') setTimeout(redraw); });

// ---- one picture: look, share, keep going ----
const show = (pic) => { const c = render(pic, 800); c.className = 'show'; c.setAttribute('aria-label', 'The picture'); return c; };
function card(id, fresh) {
  const x = store.get(id); if (!x || x.dead) return; const pic = x.pic, inDraw = G?.id === id;
  const d = box(`<h2>${fresh ? '🎉 Beautiful!' : esc(nameOf(pic.p))}</h2><div class="hold"></div>${x.hearts?.length ? `<p>❤️ from ${x.hearts.map(esc).join(', ')}</p>` : ''}${fresh ? '<p>It’s in your gallery.</p>' : ''}`, [
    ['✏️ Keep coloring', () => { if (!inDraw) draw(id, structuredClone(store.get(id).pic)); }, inDraw ? '' : 'go'], ['👥 Send to friends', () => sendTo(id), '', 1], ['🔗 Share with a link', () => linkFor(id), '', 1], ['📷 Save as a photo', () => photo(pic), '', 1],
    ...(inDraw ? [['🖼️ My gallery', gallery], ['✨ Make another', () => { leave(); menu(); }, 'go']] : [['🗑️ Take it down', () => box('<h2>🗑️ Take it down?</h2><p>This deletes the picture for good, and anyone you shared it with can’t see it any more.</p>', [['Keep it', () => card(id), 'go'], ['🗑️ Delete it', () => { store.remove(id); gallery(); }, 'bad']]), 'bad', 1], ['Close']])]);
  d.classList.add('two'); d.querySelector('.hold').append(show(pic));
}
async function photo(pic) {
  const blob = await new Promise((r) => render(pic, 1600).toBlob(r, 'image/png')), file = new File([blob], `${nameOf(pic.p).replace(/[^\w ]/g, '')}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('📷 Saved!');
}
const signFirst = async (id, why, then) => { $('dlg').close(); if (await store.signIn(why) && store.get(id)) then(id); else if (store.get(id)) card(id, G?.id === id); };
async function linkFor(id) {
  if (!store.user()) { signFirst(id, 'Links need an account, so your picture has a place to live.', linkFor); return; }
  box('<h2>🔗 One moment…</h2>'); let code; try { code = await store.link(id, true); } catch (e) { box(`<h2>🔗 Hmm</h2><p>${esc(friendly(e))}</p>`, [['◀️ Back', () => card(id, G?.id === id), 'go']]); return; }
  const url = new URL(`./?pic=${code}`, location.href.split(/[?#]/)[0]).href;
  box(`<h2>🔗 Your link</h2><p>Anyone with this link can look at your picture. It doesn’t show your name. If you change the picture, the link shows the new one.</p><p class="url">${esc(url)}</p>`, [
    ...(navigator.share ? [['📤 Share it', () => navigator.share({ title: 'My picture', url }).catch(() => {}), 'go', 1]] : []), ['📋 Copy the link', async () => { try { await navigator.clipboard.writeText(url); toast('📋 Copied!'); } catch (e) { toast('Press and hold the link to copy it'); } }, navigator.share ? '' : 'go', 1],
    ['🚫 Stop sharing', async () => { try { await store.link(id, false); toast('The link doesn’t work any more.'); card(id, G?.id === id); } catch (e) { toast(friendly(e)); } }, 'bad', 1], ['✅ Done']]);
}
const friendly = (e) => (/too many today/.test(e.message) ? 'That’s a lot of pictures for one day! Try again tomorrow.' : /full|internet/i.test(e.message) ? e.message : 'That didn’t work. Check your internet and try again.');
async function sendTo(id) {
  if (!store.user()) { signFirst(id, 'Sign in to send pictures to your friends.', sendTo); return; }
  box('<h2>👥 One moment…</h2>'); let F, list; try { F = await import('../pinochle/js/friends.js'); list = (await F.friendsList()).friends; } catch (e) { box('<h2>👥 Hmm</h2><p>Couldn’t reach your friends list. Check your internet and try again.</p>', [['◀️ Back', () => card(id, G?.id === id), 'go']]); return; }
  if (!list.length) { box('<h2>👥 No friends here yet</h2><p>Add a friend by their James Games name. Once they say yes, you can send them pictures.</p>', [['➕ Add a friend', () => F.openFriends(() => sendTo(id)), 'go'], ['🔗 Share with a link', () => linkFor(id), '', 1], ['Close']]); return; }
  const picked = new Set(), d = box(`<h2>👥 Send to…</h2><div class="list">${list.map((f, i) => `<button class="who" data-f="${i}" aria-pressed="false"><span>${esc(f.name)}</span><span></span></button>`).join('')}</div>`, [['📨 Send', async (b) => {
    if (!picked.size) { toast('Pick a friend first'); return; } b.disabled = true; try { await store.send(id, [...picked].map((i) => list[i].id)); ding(700, .2); box(`<h2>💌 Sent!</h2><p>${[...picked].map((i) => esc(list[i].name)).join(', ')} will see it on the home page and in Color Corner.</p>`, [['👍 Great', null, 'go']]); } catch (e) { b.disabled = false; toast(friendly(e)); } }, 'go', 1], ['◀️ Back', () => card(id, G?.id === id), '', 1]]);
  d.querySelector('.list').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; const i = +b.dataset.f, on = !picked.has(i); on ? picked.add(i) : picked.delete(i); b.setAttribute('aria-pressed', on); b.lastChild.textContent = on ? '✅' : ''; };
}
function got(x) {   // a picture a friend sent
  if (!x) return; if (!x.pic) { toast('That picture isn’t there any more.'); return; } if (!x.seen) { x.seen = true; store.mark(x.id, 'seen').catch(() => {}); }
  const go = async (what) => { try { await store.mark(x.id, what); return true; } catch (e) { toast(friendly(e)); return false; } };
  const d = box(`<h2>💌 From ${esc(x.name)}</h2><div class="hold"></div>`, [[x.heart ? '❤️ You love it!' : '🤍 Give it a heart', async () => { if (await go(x.heart ? 'unheart' : 'heart')) { x.heart = !x.heart; if (x.heart) ding(880, .2); got(x); } }, '', 1], ...(x.pic.p === 'blank' ? [] : [['🖍️ Color this page too', () => fresh(x.pic.p)]]), ['🗑️ Take it off my list', async () => { if (await go('gone')) { store.inbox.splice(store.inbox.indexOf(x), 1); $('dlg').close(); } }, 'bad', 1], ['Close', null, 'go']]);
  d.querySelector('.hold').append(show(x.pic));
}
async function linked(code) {   // ?pic=<code>
  box('<h2>🖍️ Opening the picture…</h2>'); let pic, err; try { pic = await store.fromLink(code); } catch (e) { err = e; }
  history.replaceState(null, '', './'); if (!pic) { box(`<h2>🖍️ ${err ? 'Couldn’t open it' : 'It’s not here'}</h2><p>${err ? 'Check your internet, then open the link again.' : 'This picture isn’t shared any more.'}</p>`, [['🎨 Make my own', null, 'go']]); return; }
  const d = box('<h2>🖍️ Look what someone made!</h2><div class="hold"></div>', [...(pic.p === 'blank' ? [] : [['🖍️ Color this page too', () => fresh(pic.p), 'go']]), ['🎨 Make my own', null, pic.p === 'blank' ? 'go' : '']]); d.querySelector('.hold').append(show(pic));
}

// ---- 🎓 learn to play ----
function learn() { coach ||= new window.JGCoach({ name: '🖍️ Color Corner', avoid: '#paper, #side', onExit: () => { coach.close(); leave(); menu(); } }); step = 1; draw(null, { p: 'fish', o: [] }, true); tips(); }
function tips() {
  if (!G || G.id || !step) return; const o = G.pic.o, n = (k) => o.filter((a) => a[0] === k).length;
  if (step === 1 && n('f') >= 1) step = 2; if (step === 3 && n('f') >= 2) step = 4; if (step === 4 && n('s') >= 1) step = 5;
  if (step === 1) coach.show({ key: 'a', title: '🪣 Fill the fish!', body: '<p>Tap the fish, and the color pours right in.</p>', point: '#paper' });
  else if (step === 2) coach.show({ key: 'b', title: '🎨 Pick another color', body: '<p>Slide to see more. Try ✨ for glitter!</p>', point: '#paints' });
  else if (step === 3) coach.show({ key: 'c', title: '🪣 Fill something else', body: '<p>Tap any other shape. Tapping a shape again changes its color.</p>' });
  else if (step === 4) coach.show(tool.kind === 'brush' ? { key: 'e', title: '🖍️ Now draw', body: '<p>Slide your finger inside a shape. Your color stays in the lines!</p>', point: '#paper' } : { key: 'd', title: '✏️ Try the pen', body: '<p>You can color with a pen, marker, chalk, spray or rainbow too.</p>', point: '[data-a=brush]' });
  else coach.done({ title: '🎉 You’ve got it!', body: '<p>↩️ takes back a mistake, and ✅ is for when you’re done. Real pictures save by themselves.</p>', buttons: [['▶️ Color for real', () => { coach.close(); leave(); pages(); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] });
}

// ---- ✏️ learn to draw (learn.js) ----
const learner = learning({ box, toast, ding, top, screen: (s) => { screen = s; },
  keep: (pic) => { if (store.mine().length >= MAX_PICS) return null; const id = crypto.randomUUID(); store.keep(id, pic); store.sync(); return id; },
  colorIn: (id) => { learner.close(); const x = store.get(id); if (!x) { menu(); return; } draw(id, structuredClone(x.pic)); tool.kind = 'drop'; bar(); } });
$('dlg').addEventListener('close', () => { if (screen === 'learn' && !learner.busy()) setTimeout(() => { if (screen === 'learn' && !learner.busy()) learner.list(); }); });
function lessonThumb(cv) {   // the menu's picture: a cat half drawn, with the dots still to go
  if (!cv?.isConnected) return; const g = cv.getContext('2d'), k = cv.width / SIZE, G = guideOf(LESSON.cat); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.width); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#212529'; g.lineWidth = 11; G.steps.slice(0, 5).forEach((r) => drawRows(g, r)); g.strokeStyle = '#9775fa'; g.lineWidth = 15; g.setLineDash([.1, 24]); G.steps.slice(5).forEach((r) => drawRows(g, r)); g.setLineDash([]);
  g.font = '120px system-ui'; g.fillText('✏️', 570, 600);
}

menu(); const q = new URLSearchParams(location.search);
store.start(redraw).then(() => { if (q.has('sent') && screen === 'menu') { history.replaceState(null, '', './'); friends(); } });
if (/^[0-9a-f]{12}$/.test(q.get('pic') || '')) linked(q.get('pic'));
