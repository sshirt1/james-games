// 🚗 Plate Spotter: the screens. States, points, badges and saves are in engine.js; the map is in map.js.
import * as E from './engine.js';
import { plate, PLATES } from './plates.js';
import { pics, twoPics, credits } from './photos.js';
import { SHAPE, MID, W, H, NEXT } from './map.js';
import { $, esc, box, toast, note, good, tada, confetti } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { sharedTrips } from './shared.js';
const HUE = ['#d9480f', '#1971c2', '#2b8a3e', '#9c36b5', '#c2255c', '#0b7285', '#5c3d2e', '#4c5fd5'], hue = (i) => HUE[i % HUE.length], CUR = 'plateSpotter.v1.cur';
const save = smallSave({ game: 'plate_spotter', key: 'plateSpotter.v1', empty: E.empty, merge: E.merge, changed: () => { crew.ready(); if (P) return; if (id && !live(id)) { id = null; shut(); } if (!$('start').hidden) menu(); else redraw(); } });
// 👥 trips shared with friends
const crew = sharedTrips({
  save, watching: () => !P && $('start').hidden && live(id)?.s > 0,
  changed: (news) => {
    if (P) return; if (!$('start').hidden) return menu(); const t = trip(), n = (t && news[id]) || []; redraw(n[0]);
    if (news['!done'] === id) toast('🏁 A friend finished this trip', 3000);
    else if (n.length) { good(); toast(n.length === 1 ? `👥 ${t.p[t.f[n[0]][0]]} got ${E.BY[n[0]].name}!` : `👥 ${n.length} new plates from the others!`, 2800); }
  },
  arrived: (k, name) => { const t = live(k); if (P || $('start').hidden || $('dlg').open) toast(`👥 ${name || 'A friend'} shared a trip with you: ${t.n}`, 3600); else box(`<div style="font-size:52px">👥</div><h2>${esc(name || 'A friend')} shared a trip with you!</h2><p><b>${esc(t.n)}</b> · ${E.found(t).length} of 51</p><p>Mark the plates you see. You’ll both see the same map.</p>`, [['▶️ Open it', () => { show = 'all'; enter(k); window.jgUsage?.start(); }, 'go'], ['☰ Later', null]]); },
  full: () => toast(`👥 A friend shared a trip, but you already have ${E.MAX_TRIPS}. Throw one away to see it.`, 4500),
});
// after a merge: what's on the screen, and the card that's up if that state was just found or taken back
function redraw(fresh) { if (!trip()) { if ($('start').hidden) { shut(); menu(); } return; } draw(fresh); if (open && E.has(trip(), open) !== openHad) card(open); }
let openHad = false, id = null, show = 'all', open = null, P = null, coach = null;   // id: the trip on screen; open: the state whose card is up; P: practice
const live = (k) => { const t = save.data.trips[k]; return t && !t.x ? t : null; };
const trip = () => (P ? P.trip : live(id));
const mark = () => { try { const t = live(id); if (t && !t.d) localStorage.setItem(CUR, JSON.stringify({ id, n: t.n, c: E.found(t).length, on: 1 })); else localStorage.removeItem(CUR); } catch (e) { /* private mode */ } };   // for the home page's Keep playing row
const keep = () => { if (P) return; save.put(); mark(); if (live(id)?.s > 0) crew.soon(); };
const current = () => { let k = null; try { k = JSON.parse(localStorage.getItem(CUR))?.id; } catch (e) { /* */ } if (k && live(k) && !live(k).d) return k; const L = E.trips(save.data).filter(([, t]) => !t.d).sort((a, b) => b[1].t - a[1].t); return L[0]?.[0] || null; };
const day = (s) => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const s1 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---- the map ---- fill(id) gives a color, or nothing for a state still to find
function usa(fill, tap) {
  const c = Object.fromEntries(E.ALL.map((x) => [x, fill(x)])), big = E.ALL.filter((x) => MID[x][2] > 34);
  return `<svg class="usa" viewBox="0 0 ${W} ${H}" ${tap ? 'aria-label="Map of the United States"' : 'role="img" aria-label="Map of the states seen"'}>${E.ALL.map((x) => `<path d="${SHAPE[x]}" data-st="${x}"${c[x] ? ` style="fill:${c[x]}"` : ''}${tap ? ` role="button" tabindex="-1" aria-label="${E.BY[x].name}${c[x] ? ', found' : ''}"` : ''}/>`).join('')}${big.map((x) => `<text x="${MID[x][0]}" y="${MID[x][1]}"${c[x] ? ' class="on"' : ''}>${x}</text>`).join('')}</svg>`;
}
// a tap just beside a tiny state still finds it: the nearest middle wins for small states
function near(e) {
  const svg = $('mapbox').querySelector('svg'), r = svg.getBoundingClientRect(), k = Math.min(r.width / W, r.height / H), x = (e.clientX - r.left - (r.width - W * k) / 2) / k, y = (e.clientY - r.top - (r.height - H * k) / 2) / k, on = e.target.closest?.('[data-st]')?.dataset.st;
  const far = (s) => Math.hypot(MID[s][0] - x, MID[s][1] - y), small = E.ALL.filter((s) => MID[s][2] < 34 && s !== 'DC').sort((a, b) => far(a) - far(b))[0]; if (on === 'DC' && k < .7) return 'MD'; /* too tiny to tap on a phone: it's in the list */ if (on && MID[on][2] < 34) return on; if (far(small) * k < 13 && !(on && far(on) < far(small))) return small; if (on) return on;
  const n = E.ALL.slice().sort((a, b) => far(a) - far(b))[0]; return far(n) * k < 30 ? n : null;
}

// ---- the trip on screen ----
function draw(fresh) {
  const t = trip(); if (!t) return menu(); const n = E.found(t).length, sc = E.score(t), one = t.p.length === 1;
  $('title').textContent = P ? '🎓 Practice' : `🚗 ${t.n}`; $('crew').hidden = $('done').hidden = !!P;
  $('hud').innerHTML = `<span class="cnt">${n} of 51</span>${P ? '' : `<button class="who with" data-with aria-label="Share this trip with friends">👥 ${t.s > 0 ? crew.who(id).length + 1 : 'Share'}</button>`}${(one ? sc : [...sc].sort((a, b) => b.points - a.points || a.i - b.i)).map((p) => `<span class="who" style="--c:${hue(p.i)}"><i></i>${esc(p.n)} <b>${p.points}</b></span>`).join('')}`;
  $('mapbox').innerHTML = usa((x) => (E.has(t, x) ? hue(t.f[x][0]) : ''), true); if (fresh) $('mapbox').querySelector(`[data-st="${fresh}"]`)?.classList.add('new');
  $('pick').innerHTML = [['all', 'A to Z'], ['left', `👀 Left ${51 - n}`], ['got', `✅ Found ${n}`]].map(([k, l]) => `<button data-show="${k}" aria-pressed="${show === k}">${l}</button>`).join('');
  const L = E.STATES.filter((s) => show === 'all' || E.has(t, s.id) === (show === 'got')), y = $('list').scrollTop;
  $('list').innerHTML = L.map((s) => `<button class="st${E.has(t, s.id) ? ' on' : ''}" data-st="${s.id}"${E.has(t, s.id) ? ` style="--c:${hue(t.f[s.id][0])}"` : ''} aria-label="${s.name}"><b>${s.id}</b><span>${s.name.replace('Washington, D.C.', 'Wash. D.C.')}</span></button>`).join('') || `<p>${show === 'got' ? 'Nothing yet. Look out the window!' : '🎉 You found them all!'}</p>`; $('list').scrollTop = y;
  if (P) tips();
}
$('pick').onclick = (e) => { const k = e.target.closest('[data-show]')?.dataset.show; if (k) { show = k; $('list').scrollTop = 0; draw(); } };
$('list').onclick = (e) => { const s = e.target.closest('[data-st]')?.dataset.st; if (s) tapState(s); };
$('mapbox').onclick = (e) => { const s = near(e); if (s) tapState(s); };
function tapState(s) { if (P && !P.ok(s)) { toast('This time, look for Texas!'); return; } card(s); }

// what the real plate looks like, to check the one on the road against
const look = (s) => `${pics(s, plate)}<p class="look">👀 ${PLATES[s.id].look}${PLATES[s.id].old && !twoPics(s) ? `<br><small>Also on the road: ${PLATES[s.id].old}.</small>` : ''}</p>`;
function card(x, fresh) {
  const t = trip(), s = E.BY[x], got = E.has(t, x), pt = E.points(x, t.h), who = got ? t.f[x][0] : -1, crew = (on) => `<div class="crewb">${t.p.map((n, i) => `<button data-who="${i}" style="--c:${hue(i)}" aria-pressed="${on === i}">${esc(n)}</button>`).join('')}</div>`;
  open = x; openHad = got; $('shade').hidden = $('sheet').hidden = false;
  $('sheet').innerHTML = got && fresh !== 'swap'
    ? `${fresh ? pics(s, plate) : look(s)}<h2>${fresh ? `🎉 ${esc(t.p[who])} got ${s.id === 'DC' ? 'D.C.' : s.name}!` : `✅ ${s.name}`}</h2><p>${fresh ? '' : `${esc(t.p[who])} spotted it${P ? '' : ` ${day(t.f[x][1])}`}. `}<span class="pts">+${s1(pt, 'point')}</span></p>${s.id === 'DC' ? '' : `<p>Capital: <b>${s.capital}</b> · ${s.nick}</p>`}<p class="fact">${s.fact}</p><button class="wide go" data-do="ok">👍 ${fresh ? 'Keep looking' : 'OK'}</button>${P ? '' : `<div class="two">${t.p.length > 1 ? '<button class="wide" data-do="swap">👪 Someone else</button>' : ''}<button class="wide" data-do="undo">↩️ Take it back</button></div>`}`
    : `${look(s)}<h2>${t.p.length > 1 ? 'Who saw it first?' : `Did you see ${s.id === 'DC' ? 'a D.C. plate' : s.name}?`}</h2><p><span class="pts">${s1(pt, 'point')}</span></p>${t.p.length > 1 ? crew(who) : '<button class="wide go" data-who="0">✅ Yes, I saw it!</button>'}<button class="wide" data-do="ok">✖️ Not this one</button>`;
  $('sheet').querySelector('.two')?.style.setProperty('grid-template-columns', t.p.length > 1 ? '' : '1fr'); $('sheet').scrollTop = 0; if (P) tips();
}
function shut() { open = null; $('shade').hidden = $('sheet').hidden = true; }
$('shade').onclick = () => { if (!P) shut(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !P) shut(); });
$('sheet').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const t = trip(), x = open;
  if (b.dataset.who != null) {
    const swap = E.has(t, x), before = P ? [] : E.earned(save.data); E.spot(t, x, +b.dataset.who); keep(); draw(x); if (swap) return card(x);
    const n = E.found(t).length, pt = E.points(x, t.h); pt >= 4 ? tada() : good(); if (pt === 10) confetti(40); card(x, true); if (P) return;
    if (n === 51 && !t.d) { shut(); tada(); confetti(120); setTimeout(() => finish(), 300); return; }
    const now = E.earned(save.data).findIndex((ok, i) => ok && !before[i]); if (now >= 0) { toast(`🏅 New badge: ${E.BADGES[now][0]} ${E.BADGES[now][1]}`, 3200); confetti(30); }
  }
  if (b.dataset.do === 'ok') { if (P && !P.end()) return; shut(); if (P) tips(); }
  if (b.dataset.do === 'swap') card(x, 'swap');
  if (b.dataset.do === 'undo') { E.unspot(t, x); keep(); shut(); draw(); toast(`↩️ ${E.BY[x].name} is back on the list`); }
};

// ---- a new trip, or changing the people and the name ----
function form(k) {
  const old = k && live(k) && structuredClone(live(k)), d = save.data; if (!old && E.trips(d).length >= E.MAX_TRIPS) return box(`<h2>That’s a lot of trips!</h2><p>You have ${E.MAX_TRIPS}. Throw one away first. The all-time map keeps its states.</p>`, [['👍 OK', null, 'go']]);
  const base = old ? [...old.p] : [], pid = old ? [...E.ids(old)] : [], ppl = old ? [...old.p] : d.people.length ? [...d.people] : [save.user()?.name || '']; const el = $('dlg');
  const read = () => { ppl.splice(0, 99, ...[...el.querySelectorAll('.pp input')].map((i) => i.value)); };
  const rows = () => { el.querySelector('#ppl').innerHTML = ppl.map((n, i) => `<div class="pp" style="--c:${hue(i)}"><span class="dot"></span><input maxlength="14" value="${esc(n)}" placeholder="Name" aria-label="Person ${i + 1}" autocomplete="off">${(old && i < old.p.length) || ppl.length < 2 ? '' : `<button type="button" data-rm="${i}" aria-label="Take out person ${i + 1}">✖️</button>`}</div>`).join(''); el.querySelector('#add').hidden = ppl.length >= E.MAX_PEOPLE; };
  el.innerHTML = `<form><h2>${old ? '👪 This trip' : '🚗 New trip'}</h2><label for="tn">Where are you going?</label><input id="tn" maxlength="30" value="${esc(old?.n || '')}" placeholder="Road trip" autocomplete="off"><label for="th">Your home state</label><select id="th"><option value="">Pick one…</option>${E.STATES.map((s) => `<option value="${s.id}"${(old?.h || d.home) === s.id ? ' selected' : ''}>${s.name}</option>`).join('')}</select><label>Who’s looking?</label><div id="ppl"></div><button type="button" class="wide" id="add">➕ Add a person</button><button class="wide go">${old ? '👍 Done' : '▶️ Let’s go!'}</button><button type="button" class="wide" id="no">↩️ Back</button></form>`;
  rows(); el.oncancel = null; el.onclick = (e) => { const r = e.target.closest('[data-rm]')?.dataset.rm; if (r != null) { read(); ppl.splice(+r, 1); rows(); } };
  el.querySelector('#add').onclick = () => { read(); ppl.push(''); rows(); [...el.querySelectorAll('.pp input')].at(-1).focus(); }; el.querySelector('#no').onclick = () => el.close();
  el.querySelector('form').onsubmit = (e) => {
    e.preventDefault(); read(); const h = el.querySelector('#th').value, n = E.text(el.querySelector('#tn').value, 30) || 'Road trip'; if (!h) { toast('Pick your home state first. Far-away plates are worth more!', 3200); el.querySelector('#th').focus(); el.querySelector('#th').style.borderColor = '#e03131'; return; }
    let p = ppl.map((x) => E.text(x, 14)); if (old) p = p.map((x, i) => x || old.p[i] || '').filter((x, i) => x || i < old.p.length); else p = p.filter(Boolean); if (!p.length) p = ['Me'];
    const d = save.data, t = old && live(k); d.home = h; d.people = p.slice(0, E.MAX_PEOPLE); d.u = E.now(); el.close(); if (old && !t) return menu();
    if (t) { p.forEach((x, i) => { const at = E.ids(t).indexOf(pid[i]); if (i >= base.length) E.addPerson(t, x); else if (x !== base[i] && at >= 0) t.p[at] = x; }); if (n !== old.n) t.n = n; if (h !== old.h) t.h = h; t.u = E.now(); }   // a friend may have changed it meanwhile
    else { id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); d.trips[id] = { n, h, p, f: {}, t: E.now(), u: E.now() }; window.jgUsage?.start(); }
    keep(); show = old ? show : 'all'; enter(id);
  };
  if (!el.open) el.showModal(); el.scrollTop = 0;
}
function enter(k) { id = k; $('start').hidden = true; mark(); draw(); }
$('crew').onclick = () => form(id);
$('back').onclick = () => { if (P) return coach.exit(); shut(); menu(); };

// ---- 🏁 the end of a trip ----
$('done').onclick = () => { const t = trip(); if (t.d) return finish(); box('<h2>🏁 Is the trip over?</h2><p>You can always open it again later.</p>' + (t.s > 0 ? '<p>👥 This finishes it for everyone in it.</p>' : ''), [['🏁 Yes, see how we did', finish, 'go'], ['▶️ Keep looking', null]]); };
function finish() {
  const t = trip(), n = E.found(t).length, sc = E.score(t).sort((a, b) => b.points - a.points), b = E.best(t), top = sc.filter((x) => x.points === sc[0].points && x.points); if (!t.d) { t.d = E.now(); t.u = E.now(); keep(); }
  if (n) tada(); const k = id;
  box(`<div style="font-size:52px">${n === 51 ? '🏆' : '🏁'}</div><h2>${n === 51 ? 'You found all 51!' : n ? `You found ${n} of 51!` : 'No plates this time'}</h2>${t.p.length > 1 && top.length ? `<p style="font-size:21px">${top.length > 1 ? `🤝 A tie: <b>${top.map((x) => esc(x.n)).join(' and ')}</b>!` : `🥇 <b>${esc(top[0].n)}</b> wins!`}</p><p>${sc.map((x) => `<span class="dot" style="--c:${hue(x.i)};vertical-align:-3px"></span> ${esc(x.n)}: ${s1(x.points, 'point')}, ${s1(x.plates, 'plate')}`).join('<br>')}</p>` : ''}${b ? `<p>Best find: <b>${E.BY[b].pic} ${E.BY[b].name}</b>, about ${E.miles(b, t.h).toLocaleString('en-US')} miles from home</p>` : ''}`,
    [...(n ? [['📤 Share the map', () => share(t), 'go']] : []), ['▶️ Open it again', () => { const o = live(k); if (!o) return menu(); delete o.d; o.u = E.now(); id = k; keep(); enter(k); }], ['☰ All trips', menu]]);
}
// a picture of the map: the trip's name, the count and the colored states (no people's names)
async function share(t, title = t?.n, fill) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1200; c.height = 900; g.fillStyle = '#1b4965'; g.fillRect(0, 0, 1200, 900); g.textAlign = 'center'; g.fillStyle = '#fff'; const F = 'Fredoka,ui-rounded,system-ui,sans-serif';
  const n = t ? E.found(t).length : Object.keys(E.everSeen(save.data)).length; g.font = `700 58px ${F}`; g.fillText(`🚗 ${title}`, 600, 78, 1120); g.fillStyle = '#ffd43b'; g.font = `700 44px ${F}`; g.fillText(`${n} of 51 license plates spotted!`, 600, 140, 1120);
  const f = fill || ((x) => (E.has(t, x) ? hue(t.f[x][0]) : '')), k = 1130 / W; g.save(); g.translate(35, 160); g.scale(k, k); g.lineJoin = 'round'; for (const x of E.ALL) { const p = new Path2D(SHAPE[x]); g.fillStyle = f(x) || '#cfe3ee'; g.fill(p); g.strokeStyle = '#0f3047'; g.lineWidth = 1.6; g.stroke(p); } g.font = `700 17px ${F}`; g.textBaseline = 'middle'; for (const x of E.ALL) if (MID[x][2] > 34) { g.fillStyle = f(x) ? '#fff' : '#2b4a5e'; g.fillText(x, MID[x][0], MID[x][1]); } g.restore();
  g.fillStyle = '#cfe3ee'; g.font = `600 28px ${F}`; g.textBaseline = 'alphabetic'; g.fillText('Plate Spotter · jamesgames.online', 600, 884);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')), file = new File([blob], 'plate-spotter.png', { type: 'image/png' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Plate Spotter' }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'plate-spotter.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast('🖼️ Picture saved!');
}

// ---- start screen ----
const gold = (e) => (x) => (!e[x] ? '' : e[x] > 4 ? '#b35c00' : e[x] > 1 ? '#e08600' : '#2b8a3e');
function menu() {
  P = null; const d = save.data, k = current(), cur = k && live(k), e = E.everSeen(d), n = Object.keys(e).length, L = E.trips(d).filter(([x]) => x !== k).sort((a, b) => b[1].t - a[1].t), got = E.earned(d);
  $('start').hidden = false; $('start').innerHTML = `<div class="card"><div style="font-size:54px">🚗</div><h2>Plate Spotter</h2><p>See a license plate from another state? Tap it on the map!</p>
    ${cur ? `<button class="wide go" data-open="${k}">▶️ Keep looking<br><small>${esc(cur.n)} · ${E.found(cur).length} of 51${withWho(k, cur)}</small></button><button class="wide" data-do="new">➕ New trip</button>` : '<button class="wide go" data-do="new">▶️ Start a trip</button>'}
    <button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your trips save on your account when there’s a signal.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your trips</button>'}<a class="wide" href="../">🏠 All games</a></div>
    ${n ? `<div class="card"><h3>🗺️ All-time map: ${n} of 51</h3><div id="allmap">${usa(gold(e))}</div><p><span class="dot" style="--c:#2b8a3e"></span> once <span class="dot" style="--c:#e08600"></span> 2 to 4 trips <span class="dot" style="--c:#b35c00"></span> 5 or more</p><button class="wide" data-do="shareall">📤 Share this map</button></div>` : ''}
    ${L.length ? `<div class="card"><h3>🧳 Other trips</h3>${L.map(([x, t]) => `<div class="row"><b>${esc(t.n)}<small>${E.found(t).length} of 51 · ${day(t.t)}${withWho(x, t)}</small></b><button class="ic" data-open="${x}" aria-label="Open ${esc(t.n)}">🗺️</button><button class="ic" data-del="${x}" aria-label="Throw away ${esc(t.n)}">🗑️</button></div>`).join('')}</div>` : ''}
    <div class="card"><h3>🏅 Badges: ${got.filter(Boolean).length} of ${got.length}</h3><div class="bgs">${E.BADGES.map(([i, name], x) => `<button data-badge="${x}" class="${got[x] ? '' : 'no'}"><span>${i}</span>${name}</button>`).join('')}</div></div>`;
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.open) { show = 'all'; enter(x.open); window.jgUsage?.start(); } if (x.do === 'new') form(); if (x.do === 'learn') learn(); if (x.do === 'shareall') share(null, 'Every state we’ve seen', gold(E.everSeen(save.data)));
  if (x.do === 'sign' && await save.signIn('Your trips will be there on any device.')) menu();
  if (x.del) { const t = live(x.del); box(`<h2>Throw away ${esc(t.n)}?</h2><p>Your all-time map keeps its states.${t.s > 0 ? ' Your friends keep the trip.' : ''}</p>`, [['Keep it', null, 'go'], ['🗑️ Throw away', () => { if (live(x.del)) E.throwAway(save.data, x.del); save.put(); crew.go(); menu(); }]]); }
  if (x.badge) { const [i, n, how] = E.BADGES[+x.badge], ok = E.earned(save.data)[+x.badge]; box(`<div style="font-size:60px">${i}</div><h2>${n}</h2><p>${how}</p><p><b>${ok ? '✅ You have it!' : 'Not yet!'}</b></p>`, [['👍 OK', null, 'go']]); }
  if (x.do === 'how') box('<h2>❓ How to play</h2><p>👀 Look at the cars around you. A plate shows which state the car is from.</p><p>🔎 Not sure? Tap the state you think it is to see its real plate.</p><p>🗣️ Call it out! Then tap that state on the map or in the list, and pick who saw it first.</p><p>⭐ Plates from far away are worth more: up to 5 points, and 10 for Alaska and Hawaii.</p><p>↩️ Wrong one? Tap the state again to take it back.</p><p>👥 Tap Share in a trip to play it with friends on their own devices.</p><p>📵 It works without a signal.</p><p>🚙 Driving? Keep your eyes on the road and let someone else tap!</p>', [['👍 Got it', null, 'go'], ['📷 Who took the plate photos?', () => box(`<h2>📷 Plate photos</h2><p>From Wikimedia Commons. We cut them out and made them smaller, and each one keeps its own license.</p><ul class="cred">${credits((k) => E.BY[k].name)}</ul>`, [['👍 OK', null, 'go']])]]);
};

// ---- 👥 share a trip with friends ----
const withWho = (k, t) => (t.s > 0 ? ` · 👥 ${crew.who(k).length ? `with ${esc(crew.who(k).map((p) => p.name).join(', '))}` : 'shared'}` : '');
$('hud').onclick = (e) => { if (e.target.closest('[data-with]')) people(id); };
async function people(k) {
  const back = () => { if (live(k) && $('start').hidden) redraw(); };
  if (!save.user()) { box('<h2>👥 Share this trip</h2><p>Play one trip with friends, each on your own device. You all see the same map!</p><p>Sign in first, so your friends can find you.</p>', [['🔑 Sign in', async () => { if (await save.signIn('Then you can share trips with your friends.')) people(k); }, 'go'], ['↩️ Back', null]]); return; }
  const el = box('<h2>👥 Share this trip</h2><p>⏳ One moment…</p>', [['↩️ Back', null]]), waiting = el.firstChild, F = await import('../pinochle/js/friends.js').catch(() => null), [pals] = F ? await Promise.all([F.friendsList().then((r) => r.friends, () => null), crew.go()]) : [null];
  if (!el.open || el.firstChild !== waiting) return; const t = live(k); if (!t) return el.close();   // closed, or something else is up
  if (!pals) { box('<h2>👥 Share this trip</h2><p>📵 This needs the internet. Try again when you have a signal.</p><p>Plates you mark meanwhile are sent later.</p>', [['👍 OK', null, 'go']]); return; }
  const on = t.s > 0, who = on ? crew.who(k) : [], keep = !on || crew.keeper(k), rest = pals.filter((p) => !who.some((w) => w.id === p.id)), pick = new Set();
  const fail = (e) => box(`<h2>That didn’t work</h2><p>${esc(/fetch|network|internet/i.test(e.message) ? 'Check your internet and try again.' : e.message)}</p>`, [['👍 OK', back, 'go']]);
  const btns = [];
  if (keep && rest.length) btns.push(['👥 Share', async () => {
    const to = [...pick]; if (!to.length) { toast('Tap a friend first'); return people(k); }
    toast('⏳ Sharing…', 6000); try { const got = await crew.share(k, to); back(); if (got.length) F.sendInvites(got, { game: 'plate-spotter', label: '🚗 Plate Spotter', code: 'TRIP' }).catch(() => {}); tada(); toast(`👥 Shared with ${pals.filter((p) => got.includes(p.id)).map((p) => p.name).join(', ') || 'your friends'}!`, 3000); } catch (e) { fail(e); }
  }, 'go']);
  if (keep) btns.push([`➕ ${pals.length ? 'Add another friend' : 'Add a friend'}`, () => F.openFriends(() => people(k)), rest.length ? '' : 'go']);
  if (on) btns.push(['👋 Stop sharing', () => box('<h2>Stop sharing?</h2><p>You keep your own copy of the trip. New plates won’t go back and forth any more.</p>', [['↩️ Keep sharing', () => people(k), 'go'], ['👋 Stop sharing', () => crew.leave(k).then(back, fail)]])]);
  btns.push(['↩️ Back', null]);
  box(`<h2>👥 ${on ? 'Playing together' : 'Share this trip'}</h2>${on ? `<div class="mates">${who.map((p) => `<div class="mate"><b>${esc(p.name)}</b>${keep ? `<button data-out="${esc(p.id)}" aria-label="Take out ${esc(p.name)}">✖️</button>` : ''}</div>`).join('') || '<p>Nobody else is in it right now.</p>'}</div>` : '<p>Friends get this trip on their own devices. Everyone marks plates on the same map, and whoever saw one first gets it.</p>'}
    ${!keep ? '' : rest.length ? `<p><b>${on ? 'Add friends' : 'Who’s playing?'}</b></p><div class="pals">${rest.map((p) => `<button type="button" data-pal="${esc(p.id)}" aria-pressed="false">${esc(p.name)}</button>`).join('')}</div>` : pals.length ? '' : '<p>You don’t have any friends on James Games yet. Add one, and once they say yes you can share.</p>'}`, btns);
  const closeOr = $('dlg').onclick;
  $('dlg').onclick = (e) => {
    const p = e.target.closest('[data-pal]')?.dataset.pal, out = e.target.closest('[data-out]')?.dataset.out;
    if (p) { if (!pick.delete(p)) pick.add(p); e.target.closest('[data-pal]').setAttribute('aria-pressed', pick.has(p)); return; }
    if (out) { box(`<h2>Take out ${esc(who.find((w) => w.id === out)?.name)}?</h2><p>They keep their own copy of the trip.</p>`, [['Keep them in', () => people(k), 'go'], ['✖️ Take out', () => crew.remove(k, out).then(() => people(k), fail)]]); return; }
    closeOr(e);
  };
}

// ---- 🎓 learn to play ----
function learn() {
  coach ||= new window.JGCoach({ name: '🚗 Plate Spotter', avoid: '#sheet', onExit: () => { coach.close(); shut(); menu(); } });
  P = { trip: { n: 'Practice', h: 'IL', p: ['You', 'Sam'], f: { IN: [1, 1] }, t: 1, u: 1 }, ok: (s) => s === 'TX' && !E.has(P.trip, 'TX'), end: () => E.has(P.trip, 'TX') }; show = 'all'; shut(); $('start').hidden = true; draw();
}
function tips() {
  const got = E.has(P.trip, 'TX');
  if (!got && !open) coach.show({ key: 'a', step: '1/3', title: '🤠 A car from Texas!', body: '<p>You see a <b>Texas</b> plate and call it out. Tap Texas on the map or in the list.</p>', point: '.usa [data-st="TX"]' });
  else if (!got) coach.show({ key: 'b', step: '2/3', title: 'Who saw it first?', body: '<p>You did! Tap <b>You</b>.</p>', point: '[data-who="0"]' });
  else if (open) coach.show({ key: 'c', step: '3/3', title: 'You got points!', body: '<p>Far-away plates are worth more. Each state has a fun fact too.</p>', point: '[data-do="ok"]' });
  else coach.done({ title: '🎉 Ready for the road!', body: '<p>Texas is your color now. Fill in as much of the map as you can!</p>', buttons: [['▶️ Play for real', () => { coach.close(); menu(); form(); }], ['🔁 Practice again', () => { coach.close(); learn(); }]] });
}
menu();
if (new URLSearchParams(location.search).has('join')) history.replaceState(null, '', './');   // from an invite: the shared trip shows up by itself
