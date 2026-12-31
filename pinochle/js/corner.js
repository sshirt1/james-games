// ⬅️ The corner buttons, the same in every game (loaded by usage.js, so a new game gets them by itself).
//   Top left:  "‹ All games", always in sight, even when a long start screen is scrolled down.
//   Top right: ❓, only for people who know the game: ❓ How to play and 🎓 Learn to play move in there from the start screen.
// A game writes its start screen the usual way (a "🏠 All games" link to ../, a ❓ How to play and a 🎓 Learn to play button).
// This file hides those and shows the corner buttons, which press the hidden ones, so a game needs no code for it, and
// without this file (it couldn't load) the buttons are simply where they always were.
//
// Who knows the game: 5 games played (usage.js counts them on this device; the account's own number, from the profile, is
// read again when a start screen still shows the big help buttons: at most every 10 minutes per device, signed in only,
// never on a timer, and never again in a game once it has 5; the start screen is redrawn when the ❓ is earned). In a game with levels, 5 levels solved count too. Such a game says how many on its
// How to play button, since its levels are on the account and the count of games isn't:
//   <button data-played="${solved}">❓ How to play</button>
export const KNOWS = 5;
const PLAYS = 'jamesGames.plays', MINE = 'jamesGames.playsAccount', SOON = 10 * 6e4;
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const root = new URL('../../', import.meta.url).pathname;
const folder = location.pathname.startsWith(root) ? location.pathname.slice(root.length).split('/')[0] : '';
const flat = (s) => String(s).replace(/[-_]/g, '');   // the tables say tiletycoon and mind_match, the folders tile-tycoon and mind-match

export function plays(game = folder) {
  const m = read(MINE), me = read('pinochle.account')?.id;
  return Math.max(read(PLAYS)?.[game] || 0, (m && m.id === me && m.n?.[flat(game)]) || 0);
}
const HELP = /^(❓\s*How (to|it)|🎓\s*Learn )/u, HOME = 'a[href="../"]', PAGES = ['groups', 'night', 'profile', 'stats', 'vote', 'charge-rush'];   // pages with no start screen: their 🏠 gets the arrow, but no words (no room)
const isHome = (a) => /^🏠\s*All games/u.test(a.textContent.trim());
const CSS = `.jgc-hide{display:none!important}
.jgcb{position:sticky;top:0;z-index:30;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;height:46px;margin:0 auto 8px;pointer-events:none;box-sizing:border-box;width:100%;max-width:760px;grid-column:1/-1;flex:none}
#app .jgc-back,.jgc-back.jgc-back,.jgc-help.jgc-help{pointer-events:auto;box-sizing:border-box;display:inline-flex!important;align-items:center;justify-content:center;gap:6px;flex:none;width:auto;min-width:46px;height:46px;min-height:46px;margin:0;padding:0 15px 0 11px;border:2px solid rgba(20,30,60,.16);border-radius:23px;background:#fff;color:#1b2a4a;font-family:inherit;font-size:17px;font-weight:700;line-height:1;text-decoration:none;white-space:nowrap;box-shadow:0 2px 7px rgba(10,15,40,.22);cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.jgc-back svg{width:13px;height:20px;flex:none}.jgc-back:active,.jgc-help:active{transform:scale(.96)}
.jgc-back:focus-visible,.jgc-help:focus-visible{outline:3px solid #ffd43b;outline-offset:2px}

.jgc-help.jgc-help{width:46px;padding:0;font-size:21px}.jgcb>:only-child.jgc-help{margin-left:auto}
.jgc-menu{position:fixed;z-index:2147483000;display:grid;gap:8px;padding:10px;border-radius:22px;background:#fff;color:#1b2a4a;box-shadow:0 10px 34px rgba(10,15,40,.4);border:2px solid rgba(20,30,60,.14)}
.jgc-menu button{min-width:210px;min-height:56px;border:0;border-radius:16px;background:#e6ecf6;color:inherit;font:inherit;font-family:inherit;font-size:19px;font-weight:700;cursor:pointer;padding:6px 16px}
.jgc-menu button.l{background:#7048e8;color:#fff}`;
const ARROW = '<svg viewBox="0 0 13 20" aria-hidden="true"><path d="M10.5 2.5 3 10l7.5 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const el = (tag, cls, html, label) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; if (label) e.setAttribute('aria-label', label); return e; };

// The box that scrolls (or covers the page) around a start screen; null when the start screen is the page itself.
function boxOf(a) {
  for (let p = a.parentElement; p; p = p.parentElement) {
    if (p === document.body || p === document.documentElement) return null;
    const c = getComputedStyle(p);
    if (/auto|scroll/.test(c.overflowY) || c.position === 'fixed') return p;
  }
  return null;
}
// Is the page's own 🏠 in sight on this start screen, or does the start screen lie on top of it?
function covers(box, link) {
  const l = link.getBoundingClientRect(), y = l.top + l.height / 2;
  for (let p = box; p && !p.contains(link); p = p.parentElement) {   // the box, or the dimmed backdrop around it
    const b = p.getBoundingClientRect(); if (y > b.top - 24 && y < b.bottom) return true;
    // the page behind a start screen that covers the window was scrolled (a long end screen): its 🏠 is out of sight, and
    // could only come back into sight under the start screen, so it can't be the way back
    if ((y < 0 || y > innerHeight) && getComputedStyle(p).position === 'fixed') return true;
  }
  return false;
}
const headLink = (near) => { const all = [...document.querySelectorAll('a[href="../"]')].filter((a) => !isHome(a) || a.classList.contains('jgc-back')).filter((a) => !a.closest('.jgc')); return all.find((a) => near?.contains(a)) || all.find((a) => a.offsetWidth) || null; };

function hide(b) {
  b.classList.add('jgc-hide');
  const p = b.parentElement, left = [...p.children].filter((c) => !c.classList.contains('jgc-hide'));
  if (!left.length && !p.matches('.card,body')) { p.classList.add('jgc-hide'); return; }
  for (const c of p.children) if (c.dataset.jgcWide) { c.style.gridColumn = ''; delete c.dataset.jgcWide; }
  // a button left alone in a row of a two-across grid gets the whole row
  const cols = getComputedStyle(p).display === 'grid' ? getComputedStyle(p).gridTemplateColumns.split(' ').length : 1, small = left.filter((c) => !/1 \/ -1|1 \/ span/.test(getComputedStyle(c).gridColumn));
  if (cols === 2 && small.length % 2) { const c = small[small.length - 1]; c.style.gridColumn = '1/-1'; c.dataset.jgcWide = 1; }
}

let menu = null;
const close = () => { menu?.remove(); menu = null; };
function open(btn, list) {
  if (menu) return close();
  menu = el('div', 'jgc-menu', ''); menu.setAttribute('role', 'menu');
  for (const b of list) {
    const text = HELP.test(b.textContent.trim()) ? b.childNodes[0].textContent.trim() : b.textContent.trim();   // without its small print
    const m = el('button', /^🎓/u.test(text) ? 'l' : '', ''); m.type = 'button'; m.setAttribute('role', 'menuitem'); m.textContent = text;
    m.onclick = (e) => { e.stopPropagation(); close(); (b.isConnected ? b : [...document.querySelectorAll('button.jgc-hide')].find((x) => x.textContent === b.textContent))?.click(); }; menu.append(m);   // the start screen may have been drawn again since
  }
  menu.style.fontFamily = getComputedStyle(btn).fontFamily;
  (btn.closest('dialog') || document.body).append(menu);
  const r = btn.getBoundingClientRect(); menu.style.top = `${r.bottom + 8}px`; menu.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  menu.firstChild.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', (e) => { if (menu && !e.target.closest?.('.jgc-menu, .jgc-help')) close(); }, true);
document.addEventListener('keydown', (e) => { if (menu && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
for (const t of ['wheel', 'touchmove']) document.addEventListener(t, close, { passive: true, capture: true });

// The bar stays at the top while the start screen scrolls, so the title and buttons slide under it. Give it the color
// behind it (one plain color, or the top of a gradient), reaching up to the edge of the box, so they slide out of sight
// instead of showing around the buttons. At the top it looks just the same as before.
function band(bar, at, box) {
  let bg = null;
  for (let p = at; p && p.nodeType === 1; p = p.parentElement) {
    const c = getComputedStyle(p);
    if (c.backgroundImage !== 'none') {   // a top-to-bottom gradient: its first color; a picture or another gradient can't be matched
      const g = /^linear-gradient\((rgb|180deg|to bottom)/.test(c.backgroundImage) && !/url\(/.test(c.backgroundImage) && c.backgroundImage.match(/rgba?\([^)]*\)/)?.[0];
      if (g && !/rgba\([^)]*,\s*0?\.\d+\)|rgba\([^)]*,\s*0\)/.test(g)) bg = g;
      break;
    }
    const m = c.backgroundColor.match(/[\d.]+/g);
    if (m && (m[3] == null || +m[3] === 1)) { bg = c.backgroundColor; break; }
    if (m && +m[3] > 0) break;   // see-through color: no band
  }
  if (!bg) return;
  const pad = box ? parseFloat(getComputedStyle(box).paddingTop) || 0 : 0;
  Object.assign(bar.style, { top: `${-pad}px`, marginTop: `${-pad}px`, paddingTop: `${pad}px`, paddingBottom: '8px', marginBottom: '0', height: `${46 + pad + 8}px`,
    background: bg });
}
function pill(a, small) { a.dataset.jgcWas = a.innerHTML; a.classList.add('jgc-back'); a.innerHTML = `${ARROW}<span>${small ? '🏠' : 'All games'}</span>`; }
function helpButton(list) {
  const b = el('button', 'jgc-help', '❓', 'How to play'); b.type = 'button'; b.setAttribute('aria-haspopup', 'menu');
  b.onclick = (e) => { e.stopPropagation(); open(b, list); }; return b;
}

let live = [];   // the corner buttons on the page now: { from: the start screen's own button, made: [what was added], link: the 🏠 made wide }
function start(a) {
  a.dataset.jgc = 1;
  const box = boxOf(a), screen = box || a.closest('main, .page, .screen, .wrap') || a.parentElement.parentElement;
  const help = [...screen.querySelectorAll('button')].filter((b) => HELP.test(b.textContent.trim()) && !b.closest('.jgc-menu'));
  const lv = help.find((b) => b.dataset.played != null), solved = +lv?.dataset.played || 0;
  const knows = help.length && Math.max(solved, plays()) >= KNOWS;
  const link = headLink(screen), made = [], inPage = link && !covers(box, link);
  if (help.length && !knows) ask();   // maybe the account has played it 5 times already
  if (!isHome(a) && !knows) return;   // no "All games" on this screen (its 🏠 is in sight): only the ❓ could be added
  if (inPage) {
    if (isHome(a)) pill(link);
    if (knows) { const h = helpButton(help); link.parentElement.append(h); made.push(h); for (const b of link.parentElement.querySelectorAll('[aria-label="How to play"]')) if (b !== h) { b.classList.add('jgc-hide'); live.push({ from: a, made: [], shown: b }); } }
  } else {
    const at = box || screen, bar = el('div', 'jgcb', ''), y = at.scrollTop;
    band(bar, at, box);
    if (isHome(a)) { const l = el('a', 'jgc-back', `${ARROW}<span>All games</span>`); l.href = '../'; bar.append(l); }
    if (knows) bar.append(helpButton(help));
    at.style.overflowAnchor = 'none'; at.style.scrollPaddingTop = '62px';
    if (getComputedStyle(at).display === 'grid') at.style.gridTemplateRows = 'auto 1fr';   // the card stays in the middle of what's left
    at.prepend(bar); if (y) at.scrollTop = y;
    made.push(bar);
  }
  if (isHome(a)) hide(a);
  if (knows) help.forEach(hide);
  live.push({ from: a, made, link: inPage && isHome(a) ? link : null });
}
function look() {
  live = live.filter((x) => {
    if (x.from.isConnected && (!x.link || x.link.isConnected) && x.made.every((m) => m.isConnected)) return true;
    x.made.forEach((m) => m.remove()); x.shown?.classList.remove('jgc-hide'); delete x.from.dataset.jgc;
    if (x.link && !x.from.isConnected) { x.link.innerHTML = x.link.dataset.jgcWas; x.link.classList.remove('jgc-back'); }
    return false;
  });
  for (const a of document.querySelectorAll(HOME)) if (!a.dataset.jgc && !a.closest('.jgcb,dialog') && isHome(a) && !a.classList.contains('jgc-back')) start(a);
  if (menu && !document.querySelector('.jgc-help')) close();
}

// Start over: put the start screen's own buttons back and add the corner buttons again (after the account's numbers came).
function redo() {
  close();
  for (const x of live) { x.made.forEach((m) => m.remove()); x.shown?.classList.remove('jgc-hide'); delete x.from.dataset.jgc; if (x.link) { x.link.innerHTML = x.link.dataset.jgcWas; x.link.classList.remove('jgc-back'); } }
  live = [];
  for (const e of document.querySelectorAll('.jgc-hide')) e.classList.remove('jgc-hide');
  for (const e of document.querySelectorAll('[data-jgc-wide]')) { e.style.gridColumn = ''; delete e.dataset.jgcWide; }
  look();
}

// Asked once per page, a moment after a start screen shows its big help buttons (not on pages already past 5).
let asked = false;
function ask() { if (!asked) { asked = true; setTimeout(() => mine().catch(() => {}), 1500); } }

// The account's own numbers, so somebody who has played for months isn't a beginner on a new device.
async function mine() {
  const id = read('pinochle.account')?.id, m = read(MINE), age = m?.id === id ? Date.now() - m.at : Infinity;
  if (!id || age < SOON || plays() >= KNOWS) return;
  const before = plays() >= KNOWS;
  const a = await (await import('./cloudlogin.js')).accounts(); if (a?.account.user?.id !== id) return;
  const { data, error } = await a.sb.rpc('jg_profile', { p: id, p_tz: 'UTC' }); if (error || !data) return;
  localStorage.setItem(MINE, JSON.stringify({ id, at: Date.now(), n: Object.fromEntries((data.games || []).map((g) => [flat(g.game), g.n])) }));
  if (!before && plays() >= KNOWS) redo();
}

if (folder) {
  const s = document.createElement('style'); s.id = 'jgCornerCss'; s.textContent = CSS; document.head.append(s);
  if (PAGES.includes(folder) && !/usage|feedback/.test(location.pathname)) { const l = headLink(); if (l && l.textContent.trim() === '🏠') pill(l, true); }
  look(); new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
}
