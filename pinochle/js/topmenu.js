// ☰ One menu for the top bar, the same in every live online game, so a phone's top bar isn't full of icons.
// Tapping ☰ drops down a list: 🎤 mic, 📷 camera, ❓ how to play, the options people rarely change (speed, sound, the moves
// list, screen sharing, big screen), and last 🚪 Game menu, which is what ☰ itself used to do (leave, finish later, start over).
// What stays on the bar: 🏠, 😀 and 💬, the host's 👥, scores and things used while playing (last trick, hint, pause).
//
// The games don't call this: reactions.js, which every live game has, does. A game keeps its normal buttons in its top bar
// (#micBtn, #camBtn, #helpBtn, #speedBtn…: see ITEMS) and shows, hides and changes them as if they were still there. This
// hides them, lists the ones the game is showing, and passes a tap on. ☰ gets a green 🎤 / 📷 mark while yours are on.
// In the 🎓 practice round ☰ goes straight to the game (it stops the practice).

const MENUS = '#menuBtn,#newBtn,#roomMenu,#menu';
const isOn = (b) => b.classList.contains('on');
// [the button, its [emoji, words] now, stay open after a tap?]
const ITEMS = [
  ['#micBtn,#micR,#micG', (b) => (isOn(b) ? ['🎤', 'Mic is on'] : ['🔇', 'Turn on mic']), true],
  ['#camBtn,#camR,#camG', (b) => (isOn(b) ? ['📷', 'Camera is on'] : ['🚫', 'Turn on camera']), true],
  ['#shareBtn', (b) => ['🖥️', isOn(b) ? 'Sharing screen' : 'Share my screen'], true],
  ['#soundBtn,#sndB', (b) => (b.textContent.trim() === '🔊' ? ['🔊', 'Sound is on'] : ['🔈', 'Turn on sound']), true],
  ['#speedBtn', (b) => [b.textContent.trim(), `Computers: ${b.textContent.trim() === '🐇' ? 'fast' : 'slow'}`], true],
  ['#movesBtn', () => ['📜', 'Moves this round']],
  ['#screenBtn', () => ['📺', 'Big screen']],
  ['#helpBtn,#helpR,#helpG', () => ['❓', 'How to play']],
];

const CSS = `
[data-tm]{display:none!important}
.tm-btn{position:relative}
.tm-btn[data-live]:not([data-live=""])::after{content:attr(data-live);position:absolute;top:-6px;right:-5px;height:21px;padding:0 3px;border-radius:11px;background:#2bb673;font:13px/21px system-ui,sans-serif;white-space:nowrap}
.tm-list{position:fixed;z-index:73;display:flex;flex-direction:column;gap:6px;width:min(290px,calc(100vw - 16px));box-sizing:border-box;padding:8px;border-radius:20px;overflow:auto;
  background:#1d2b4a;box-shadow:0 10px 34px rgba(0,0,0,.55);font:800 18px/1.2 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif}
.tm-list[hidden]{display:none}
.tm-list button{display:flex;align-items:center;gap:12px;width:100%;min-height:54px;flex:none;border:0;border-radius:14px;padding:4px 14px;background:rgba(255,255,255,.12);color:#fff;font:inherit;text-align:left;cursor:pointer;
  -webkit-tap-highlight-color:transparent}
.tm-list button.on{background:#2bb673}
.tm-list button:active{transform:scale(.97)}
.tm-list .e{font-size:25px;line-height:1;width:32px;text-align:center;flex:none}
.tm-list small{display:block;font-size:14px;font-weight:600;opacity:.8}
@media print{.tm-list{display:none!important}}
`;

let list = null, menu = null, passing = false;
// The game's own buttons in this ☰'s top bar, only those the game is showing right now.
const inBar = (m) => ITEMS.flatMap(([q, words, stay]) => { const b = m.parentElement.querySelector(q); return b ? [{ b, words, stay }] : []; });
const wanted = (b) => {
  const had = b.hasAttribute('data-tm');
  b.removeAttribute('data-tm');
  const yes = getComputedStyle(b).display !== 'none';
  if (had) b.setAttribute('data-tm', '');
  return yes;
};
const row = (i, on, e, text, small) => `<button type="button" data-tmi="${i}" class="${on ? 'on' : ''}"><span class="e">${e}</span><span>${text}${small ? `<small>${small}</small>` : ''}</span></button>`;

function draw() {
  if (!menu) return;
  const html = inBar(menu).map((x, i) => (wanted(x.b) ? row(i, x.stay && isOn(x.b), ...x.words(x.b)) : '')).join('')
    + row('menu', false, '🚪', 'Game menu', 'Leave or start over');
  if (list._html !== html) { list._html = html; list.innerHTML = html; }
}
function open(m) {
  menu = m;
  draw();
  list.hidden = false;
  const r = m.getBoundingClientRect(), w = list.offsetWidth;
  list.style.top = `${Math.round(r.bottom + 8)}px`;
  list.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 < innerWidth / 2 ? r.left : r.right - w)))}px`;
  list.style.maxHeight = `${Math.round(innerHeight - r.bottom - 16)}px`;
  m.setAttribute('aria-expanded', 'true');
}
function close() {
  if (!menu) return;
  menu.setAttribute('aria-expanded', 'false');
  menu = null; list.hidden = true;
}
// 🎤 📷 on ☰ while they're on, so nobody forgets. (Pinochle keeps its two in its own menu.)
function marks(m) {
  const on = [['#micBtn,#micR,#micG,#menuDlg .media-mic', '🎤'], ['#camBtn,#camR,#camG,#menuDlg .media-cam', '📷']]
    .map(([q, e]) => { const b = m.parentElement.querySelector(q) || (m._own && document.querySelector(q)); return b && isOn(b) ? e : ''; }).join('');
  if (m.dataset.live !== on) m.dataset.live = on;
}

export function topMenu() {
  if (list || typeof document === 'undefined') return;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
  list = document.createElement('div');
  list.className = 'tm-list'; list.hidden = true;
  document.body.append(list);
  const all = [...document.querySelectorAll(MENUS)];
  for (const m of all) {
    m._own = !!document.querySelector('#menuDlg');   // Pinochle: ☰ opens its own menu, which has everything in it
    m.classList.add('tm-btn');
    const items = inBar(m).map((x) => x.b);
    for (const b of items) b.setAttribute('data-tm', '');
    const watch = new MutationObserver(() => { marks(m); if (menu === m) draw(); });
    for (const b of m._own ? document.querySelectorAll('#menuDlg [data-media]') : items) watch.observe(b, { attributes: true, attributeFilter: ['class', 'style', 'hidden'], childList: true, characterData: true, subtree: true });
    marks(m);
  }
  // before the game's own tap handlers
  document.addEventListener('click', (e) => {
    const m = e.target.closest?.(MENUS);
    if (!m || passing || m._own || !all.includes(m) || document.querySelector('.jgc')) return;
    e.preventDefault(); e.stopPropagation();
    if (menu === m) close(); else open(m);
  }, true);
  list.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-tmi]');
    if (!b || !menu) return;
    const m = menu;
    if (b.dataset.tmi === 'menu') { close(); passing = true; try { m.click(); } finally { passing = false; } return; }
    const x = inBar(m)[Number(b.dataset.tmi)];
    if (!x.stay) close();
    x.b.click();
  });
  document.addEventListener('pointerdown', (e) => { if (menu && !e.target.closest?.('.tm-list') && !menu.contains(e.target)) close(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  addEventListener('resize', close);
}
