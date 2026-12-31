// Franchise Frenzy: the screen. The rules live in engine.js (window.FF).
// Sign-in and avatars use Pinochle's shared code, so one account works in every game.
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// 🎓 Learn to play (shared tip box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';

const FF = window.FF;
const { fmt, fmtTime } = FF;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EVENTS_FROM = 2; // events unlock on level 3

/* ───────── saves: one per account on this device (plus a guest one), and in the cloud when signed in ───────── */
const GUEST_KEY = 'franchiseFrenzy.v1';
const keyFor = () => (account.user ? `${GUEST_KEY}.${account.user.id}` : GUEST_KEY);
const REV_KEY = () => keyFor() + '.rev';
function readSave(key) { try { return FF.migrate(JSON.parse(localStorage.getItem(key) || 'null')); } catch (e) { return null; } }
let S = readSave(keyFor()) || FF.newGame();
let dirty = false;
function save() {
  if (practice) return;   // 🎓 the practice team is never saved
  S.last = Date.now(); S.saved = Date.now(); dirty = true;
  if (S.event) S.event.score = Math.round(FF.eventScore(S) * 1000) / 1000;
  try { localStorage.setItem(keyFor(), JSON.stringify(S)); } catch (e) { /* private mode */ }
}

/* Two devices, one franchise: S.act is when the player last did something themselves (coaches earning by themselves don't
   count), and SYNC_KEY remembers the act this device last had in step with the account. So a device left open that nobody has
   touched since always takes the account's copy; only when both were really played apart does the better one have to be picked. */
const cloud = { state: 'off', rev: 0, busy: false, lastPush: 0, lastPull: 0 }; // state: off | loading | ok | missing | offline
const SYNC_KEY = () => keyFor() + '.act';
const missingFn = (e) => /PGRST202|could not find the function|does not exist|schema cache/i.test(`${e?.code} ${e?.message}`);
function inStep(act) { try { localStorage.setItem(SYNC_KEY(), String(act || 0)); } catch (e) { /* */ } }
const unsent = () => { const x = localStorage.getItem(SYNC_KEY()); return x == null || (S.act || 0) > +x; }; // played here since the last time in step
// Which copy to keep when both changed: further in the seasons, then the one played last.
function better(a, b) {
  const [x, y] = [FF.progressScore(a), FF.progressScore(b)];
  for (let i = 0; i < 2; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b;
  return (a.act || 0) !== (b.act || 0) ? ((a.act || 0) > (b.act || 0) ? a : b) : FF.further(a, b);
}
// Get the account's copy: when the game opens, and every time this device is looked at again.
async function cloudLoad() {
  if (!sb || !account.user) { cloud.state = 'off'; return; }
  if (practice || cloud.busy) return;
  const me = account.user.id, was = cloud.state, mine = unsent(); // (asked before a tap that comes while it's loading)
  cloud.busy = true; cloud.lastPull = Date.now(); if (was !== 'ok') cloud.state = 'loading';
  cloud.rev = +(localStorage.getItem(REV_KEY()) || 0);
  let push = false;
  try {
    const { data, error } = await sb.rpc('franchise_frenzy_load');
    if (account.user?.id !== me) return;
    if (error) { cloud.state = missingFn(error) ? 'missing' : 'offline'; return; }
    cloud.state = 'ok';
    const server = data && FF.migrate(data.state), news = data && data.rev !== cloud.rev;
    if (data) setRev(data.rev);
    if (server && news && (!mine || better(server, S) === server)) adopt(server); else push = true;
  } catch (e) { cloud.state = 'offline'; } finally { if (account.user?.id === me) cloud.busy = false; refreshAfterLoad(); }
  if (push) await cloudPush(true);
}
function setRev(r) { cloud.rev = r || 0; try { localStorage.setItem(REV_KEY(), String(cloud.rev)); } catch (e) { /* */ } }
// Switch to the account's copy.
function adopt(server) {
  if (practice) { practice.saved = server; return; }   // 🎓 it comes back when practice ends
  const news = (server.act || 0) !== (S.act || 0) || server.level !== S.level; // (not when the other device has only been earning)
  S = server; S.last = Math.min(Date.now(), S.last || Date.now());
  inStep(S.act);
  catchUp(Date.now(), false); save();
  if (!news) return;
  if (playing) {
    buildField();
    if (sheetKind === 'shop') keepScroll(shopSheet); if (sheetKind === 'roster') keepScroll(rosterSheet); if (sheetKind === 'boxes') boxesSheet();
  }
  toast('☁️ Up to date with your other device');
}
async function cloudPush(force) {
  if (practice || !sb || !account.user || cloud.busy || cloud.state === 'missing') return;
  if (!dirty && !force) return;
  const me = account.user.id, mine = unsent(), act = S.act || 0; let again = false;
  cloud.busy = true; dirty = false; cloud.lastPush = Date.now();
  try {
    const { data, error } = await sb.rpc('franchise_frenzy_save', { p_state: S, p_rev: cloud.rev });
    if (account.user?.id !== me) return;
    if (error) { if (missingFn(error)) cloud.state = 'missing'; else { cloud.state = 'offline'; dirty = true; } return; }
    cloud.state = 'ok'; setRev(data.rev);
    if (data.ok) { inStep(act); return; }
    // Another device saved since: take its copy, unless this one was played too and is the better one.
    const server = FF.migrate(data.state);
    if (server && (!mine || better(server, S) === server)) adopt(server);
    else again = dirty = true;
  } catch (e) { cloud.state = 'offline'; dirty = true; } finally { if (account.user?.id === me) cloud.busy = false; }
  if (again) return cloudPush(true);
}
// Back on this device (the tab, the app or the window): see whether the franchise was played somewhere else meanwhile.
function lookAgain() { if (!document.hidden && account.user && cloud.state !== 'missing' && Date.now() - cloud.lastPull > 3000) cloudLoad(); }
// When someone signs in on this device for the first time, their guest franchise comes with them.
function switchedUser() {
  let mine = readSave(keyFor());
  if (account.user && !mine) {
    const guest = readSave(GUEST_KEY);
    if (guest && (guest.level > 0 || guest.lifetime > 0)) { mine = guest; try { localStorage.removeItem(GUEST_KEY); } catch (e) { /* */ } }
  }
  S = mine || FF.newGame();
  cloud.busy = false; cloud.state = 'off';
  catchUp(Date.now(), false);
  view = 'main';
  if (playing) buildField();
  updateStart();
  cloudLoad();
}
function refreshAfterLoad() { updateStart(); if (playing) { renderTop(); renderSide(true); } }

/* ───────── little helpers ───────── */
let toastTimer = 0;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); t.style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.classList.add('hidden'), 300); }, 2600);
}
let sheetKind = null;
function sheet(html, kind = 'other') {
  sheetKind = kind;
  $('sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>` + html;
  $('overlay').classList.remove('hidden');
  $('sheet').scrollTop = 0;
}
// Redraw a sheet without jumping back to its top.
function keepScroll(draw) { const y = $('sheet').scrollTop; draw(); $('sheet').scrollTop = y; }
function closeSheet() { $('overlay').classList.add('hidden'); $('sheet').innerHTML = ''; sheetKind = null; }
$('overlay').addEventListener('click', (e) => { if (e.target === $('overlay') || e.target.closest('[data-close]')) closeSheet(); });

let playing = false, counted = false;
let view = 'main'; // 'main' (the season) or 'event'
const eventOn = () => S.level >= EVENTS_FROM && S.event && S.event.board;
const board = () => (view === 'event' && eventOn() ? S.event.board : S.main);
const teamName = () => FF.teamName(S);
const sportOfBoard = (B) => FF.boardSport(B);

const xs = (v) => (v >= 100 ? fmt(v) : v.toFixed(2).replace(/\.?0+$/, ''));
/* ───────── the field of money makers ───────── */
let tiles = [];
function buildField() {
  const B = board(), ev = B.event ? FF.eventInfo(S.event.slot).def : null, li = FF.levelInfo(S.level);
  const colors = ev ? ev.color : li.sport.field;
  document.documentElement.style.setProperty('--f1', colors[0]);
  document.documentElement.style.setProperty('--f2', colors[1]);
  $('fieldTitle').textContent = ev ? `${ev.emoji} ${ev.name}` : `${li.sport.emoji} ${teamName()} ${li.sport.name}`;
  $('app').classList.toggle('eventview', !!ev);
  const grid = $('grid'); grid.innerHTML = '';
  tiles = B.stations.map((_, k) => { const el = document.createElement('div'); el.className = 'st'; grid.appendChild(el); return { el, state: '' }; });
  renderTiles(true); renderTabs(); renderSide(true); renderTop();
}

function tileHTML(B, k) {
  const s = FF.stationInfo(B, k), st = B.stations[k];
  if (st.lv <= 0) {
    return `<div class="st-top"><span class="em">${s.emoji}</span><div><b>${s.name}</b><small>🔒 Not open yet</small></div></div>
      <button class="lockbtn" data-open="${k}">🔓 Open · 🪙 ${fmt(FF.bCost(B, k, 0, 1))}</button>`;
  }
  return `<div class="st-top"><span class="em">${s.emoji}</span><div><b>${s.name}</b><small data-f="lv"></small></div><span class="coachbadge" data-f="coach"></span></div>
    <button class="tapzone" data-tap="${k}"><span class="fill" data-f="fill"></span><span class="txt"><span data-f="profit"></span><span data-f="time"></span></span></button>
    <div class="ms"><span data-f="msTxt"></span><span class="meter"><i data-f="msBar"></i></span></div>
    <div class="st-btns"><button class="up" data-buy="${k}" data-f="upBtn"><span data-f="upTxt"></span><small data-f="upCost"></small></button>
      <button class="hire" data-hire="${k}" data-f="hireBtn">🧢 Coach<small data-f="hireCost"></small></button></div>`;
}

// Only touch text that changed: swapping it on every frame made Safari lose clicks that landed on the words of a button.
const put = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };
function renderTiles(force) {
  const B = board(), boosts = FF.boardBoosts(S, B), mults = boosts.mult, hype = Date.now() < S.hypeUntil ? 2 : 1;
  const firstLocked = B.stations.findIndex((st) => st.lv <= 0);
  tiles.forEach((t, k) => {
    const st = B.stations[k], state = st.lv > 0 ? 'open' : 'locked';
    if (force || state !== t.state) {
      t.state = state; t.el.className = 'st' + (state === 'locked' ? ' locked' : '');
      t.el.innerHTML = tileHTML(B, k);
      t.f = {}; t.el.querySelectorAll('[data-f]').forEach((n) => { t.f[n.dataset.f] = n; });
    }
    if (state === 'locked') {
      t.el.classList.toggle('hiddenlock', k > firstLocked);
      t.el.querySelector('.lockbtn').disabled = B.coins < FF.bCost(B, k, 0, 1);
      return;
    }
    const s = { id: FF.STATIONS[k].id, time: FF.runTime(B, k, S, boosts.speed) }, f = t.f, profit = FF.bProfit(B, k, st.lv, mults) * hype;
    const nm = FF.nextMilestone(st.lv), prevM = Math.max(0, ...FF.MILESTONES.filter((m) => m <= st.lv), st.lv >= 1000 ? Math.floor(st.lv / 100) * 100 : 0);
    const stars = FF.milestonesHit(st.lv);
    const ab = mults[s.id], sp = boosts.speed[k];
    put(f.lv, `Level ${st.lv}` + (stars ? ` · ⭐×${stars > 30 ? '2^' + stars : 2 ** stars}` : '') + (ab > 1.001 ? ` · 🧑‍🤝‍🧑×${xs(ab)}` : '') + (sp > 1.001 ? ` · ⚡×${xs(sp)}` : ''));
    put(f.coach, st.coach ? '🧢' : '');
    put(f.profit, '🪙 ' + fmt(profit));
    const fast = st.coach && s.time < 0.35, zone = f.fill.parentNode;
    zone.classList.toggle('idle', !st.coach && !st.run);
    zone.classList.toggle('fast', fast);
    put(f.time, !st.coach && !st.run ? '👆 TAP!' : fmtTime((1 - st.prog) * s.time * 1000));
    f.fill.style.transform = `scaleX(${fast ? 1 : st.run || st.coach ? st.prog : 0})`;
    put(f.msTxt, `⭐ ×2 at ${nm}`);
    f.msBar.style.width = Math.min(100, (st.lv - prevM) / (nm - prevM) * 100) + '%';
    const n = FF.buyCount(S, B, k), c = FF.bCost(B, k, st.lv, n);
    put(f.upTxt, `⬆️ +${n}`);
    put(f.upCost, '🪙 ' + fmt(c));
    f.upBtn.disabled = B.coins < c * (1 - 1e-9);
    f.hireBtn.classList.toggle('hidden', st.coach);
    const cc = FF.bCoach(S, B, k);
    put(f.hireCost, '🪙 ' + fmt(cc));
    f.hireBtn.disabled = B.coins < cc;
  });
}

function renderTabs() {
  const on = eventOn();
  $('tabs').classList.toggle('hidden', !on);
  if (!on) return;
  const info = FF.eventInfo(S.event.slot), tp = FF.eventTierProgress(S);
  $('tabMain').classList.toggle('on', view === 'main');
  $('tabEvent').classList.toggle('on', view === 'event');
  $('tabMainTxt').textContent = `Season ${S.level + 1}`;
  $('tabEventTxt').textContent = `${info.def.name} · ${fmtTime(info.endsAt - Date.now())}`;
  $('tabEventIco').textContent = info.def.emoji;
  $('tabEventBadge').textContent = `${tp.given}/${tp.goals.length}`;
}

/* ───────── side panel: season tasks, or event prizes ───────── */
function taskText(B, task) {
  const s = task.s != null ? FF.stationInfo(B, task.s) : null;
  switch (task.t) {
    case 'earn': return ['🪙', `Earn ${fmt(task.n)} coins`];
    case 'open': return [s.emoji, `Open the ${s.name}`];
    case 'coach': return ['🧢', `Hire a coach for the ${s.emoji} ${s.name}`];
    case 'level': return [s.emoji, `${s.name} to level ${task.n}`];
    case 'stars': return ['⭐', `Reach ${task.n} star milestones in all`];
    case 'hype': return ['📣', `Use Hype ${task.n} times`];
    case 'haul': return ['📣', `Earn ${fmt(task.n)} during Hype`];
  }
  return ['❓', ''];
}
const starsText = (B, t) => `⭐ ${FF.starsOf(B)} of ${t.n}. Upgrade to 10, 25, 50, 100… to get more`;
let sideSig = '';
/* How fast coins are coming in, for "about how long" hints: what the coaches make (a steady average, so
   money makers that pay out in big chunks every few minutes don't make it jump), plus your taps in the last minute. */
const tapLog = { main: [], event: [] };
function trackTaps(r, now) {
  for (const [key, B, done] of [['main', S.main, r.done], ['event', eventOn() ? S.event.board : null, r.event.done]]) {
    const log = tapLog[key];
    if (B && done.length) {
      const mults = FF.boardMults(S, B);
      for (const k of done) if (!B.stations[k].coach) log.push({ t: now, c: FF.bProfit(B, k, B.stations[k].lv, mults), B });
    }
    while (log.length && (now - log[0].t > 60e3 || log[0].B !== B)) log.shift();
  }
}
// Coins a second from your taps in the last minute (without Hype).
function tapRate(B) {
  const taps = tapLog[B.event ? 'event' : 'main'].filter((x) => x.B === B);
  return taps.length ? taps.reduce((a, x) => a + x.c, 0) / Math.max(20, (Date.now() - taps[0].t) / 1000) : 0;
}
// Seconds until `need` more coins come in: each coach pays when its bar fills (so this counts down
// smoothly even when a big money maker pays only every few minutes), plus your taps, with double
// money for the Hype time that's left.
function etaSeconds(B, need) {
  const { mult: mults, speed } = FF.boardBoosts(S, B), h = Math.max(0, (S.hypeUntil - Date.now()) / 1000), tr = tapRate(B);
  const runs = B.stations.map((st, k) => (st.coach && st.lv > 0 ? { p: FF.bProfit(B, k, st.lv, mults), T: FF.runTime(B, k, S, speed), prog: st.prog || 0 } : null)).filter(Boolean);
  if (!runs.length && !(tr > 0)) return Infinity;
  const by = (x) => runs.reduce((a, r) => a + r.p * Math.floor(r.prog + x / r.T), 0) + tr * x; // coins by x seconds from now
  const earned = (t) => by(t) + by(Math.min(t, h));                                              // the Hype part counts twice
  let hi = 1; while (earned(hi) < need) { hi *= 2; if (hi > 400 * 86400) return 1e12; } // over a year
  let lo = 0; for (let n = 0; n < 40 && hi - lo > 0.5; n++) { const mid = (lo + hi) / 2; if (earned(mid) >= need) hi = mid; else lo = mid; }
  return hi;
}
// Coins still needed for a task: earning counts everything earned, the rest need coins in hand.
function coinsNeeded(B, task) {
  if (FF.taskDone(B, task)) return 0;
  if (task.t === 'earn') return task.n - B.earned;
  if (task.s == null) return 0;
  const st = B.stations[task.s]; if (!st) return 0;
  let c = 0;
  if (task.t === 'open') c = FF.bCost(B, task.s, 0, 1);
  if (task.t === 'level') c = FF.bCost(B, task.s, st.lv, task.n - st.lv);
  if (task.t === 'coach') c = (st.lv > 0 ? 0 : FF.bCost(B, task.s, 0, 1)) + FF.bCoach(S, B, task.s);
  return c - B.coins;
}
function etaText(B, need, spend) {
  if (!(need > 0)) return spend ? '✅ You have the coins!' : '';
  const sec = etaSeconds(B, need), more = spend ? `🪙 ${fmt(need)} more · ` : '';
  if (!isFinite(sec)) return more + '⏱️ Tap or hire coaches to earn';
  return more + (sec > 365 * 86400 ? '⏱️ Over a year at this speed: upgrade!' : `⏱️ About ${fmtTime(sec * 1000)} at this speed`);
}
// Events run on one schedule for everyone: Monday 00:00 → Thursday 12:00 → Monday 00:00 (UTC), shown in local time.
function whenText(info) {
  const f = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return `🗓️ ${f(info.startsAt)} → ${f(info.endsAt)}. Same times for everyone.`;
}
function renderSide(force) {
  if (view === 'event' && eventOn()) return renderEventSide(force);
  const li = FF.levelInfo(S.level), B = S.main, tasks = li.tasks;
  const vis = FF.visibleTasks(S), done = B.claimed.filter(Boolean).length;
  const sig = 'm' + S.level + '|' + vis.map((i) => i + ':' + FF.taskDone(B, tasks[i])).join(',') + '|' + done + '|' + teamName();
  if (force || sig !== sideSig) {
    sideSig = sig;
    $('side').innerHTML = `<button class="panel lvbtn" data-franchise>
        <div class="lvhead"><div class="big">${li.sport.emoji}</div><div><h2>${esc(teamName())}</h2><p>Level ${S.level + 1} · ${li.league.emoji} ${esc(li.league.name)}</p></div><span class="more">🏢</span></div>
        <div class="meter"><i style="width:${done / tasks.length * 100}%"></i></div>
        <p class="away">${done} of ${tasks.length} tasks done · 🏆 ${S.trophies}</p></button>
      <div class="panel tasks"><h3>📋 Season tasks</h3>${vis.map((i) => {
        const task = tasks[i], [ic, txt] = taskText(B, task), ok = FF.taskDone(B, task), r = FF.taskReward(S.level, i);
        return `<div class="task" data-task="${i}"><div class="ti">${ic}</div><div class="tt">${esc(txt)}<div class="meter"><i data-tm="${i}"></i></div><div class="eta" data-eta="${i}"></div></div>
          <button class="${ok ? 'go' : ''}" data-claim="${i}">${ok ? '✅ Get' : ''}<br>💎${r.gems}${r.box ? ' 🎁' : ''}</button></div>`;
      }).join('')}
      ${FF.levelComplete(S) ? `<button class="winbtn" data-win>🏆 Win the season!</button>` : ''}</div>
      <div class="panel away" id="awayInfo"></div>`;
  }
  vis.forEach((i) => {
    const m = document.querySelector(`[data-tm="${i}"]`); if (m) m.style.width = FF.taskProgress(B, tasks[i]) * 100 + '%';
    const e = document.querySelector(`[data-eta="${i}"]`), t = tasks[i];
    if (e) e.textContent = FF.taskDone(B, t) ? '' : t.t === 'stars' ? starsText(B, t) : etaText(B, coinsNeeded(B, t), t.t !== 'earn');
  });
  const ar = FF.awayRate(S, B), ai = $('awayInfo');
  if (ai) ai.innerHTML = ar > 0 ? `🧢 Coaches earn <b>🪙 ${fmt(ar)}</b>/sec, even while you're away (up to ${FF.awayCap(S) / 3600e3} hours).`
    : '🧢 Hire coaches and your money makers run by themselves, even when the game is closed!';
}
let evOpen = false;   // the event's other prizes and its explanation: folded until asked for, so the money makers stay in sight
function renderEventSide(force) {
  const ev = S.event, info = FF.eventInfo(ev.slot), tp = FF.eventTierProgress(S), B = ev.board;
  const sig = 'e' + ev.slot + '|' + tp.given + '|' + evOpen;
  const star = FF.CARD[FF.eventStar(ev.slot)], sized = !!B.size;
  if (force || sig !== sideSig) {
    sideSig = sig;
    $('side').innerHTML = `<div class="panel">
        <div class="lvhead"><div class="big">${info.def.emoji}</div><div><h2>${esc(info.def.name)}</h2><p>Ends in <span id="evLeft"></span></p></div></div>
        ${evOpen ? `<p class="away">${whenText(info)}</p>
        <p class="away">${sized ? `Finish ${tp.goals.length} challenges, one after the other, to win prizes` : `Earn event coins to win ${tp.goals.length} prizes`}, including <b>${esc(star.name)}</b> (${esc(star.team)} #${star.num}), a legend who boosts everything!</p>${sized ? '<p class="away">⚖️ Events are sized to your team, so everybody gets a real challenge. Athletes you add during the event help a little too.</p>' : ''}` : ''}
        <button class="evlb" data-evlb>🏆 Event leaderboard</button></div>
      <div class="panel tasks"><button class="evfold" data-evfold aria-expanded="${evOpen}"><b>${sized ? '🎯 Challenges' : '🎁 Event prizes'}</b><small>${tp.given} of ${tp.goals.length}</small><span>${evOpen ? 'Less ▴' : 'See all ▾'}</span></button><div class="tiers">${tp.given >= tp.goals.length && !evOpen ? '<div class="tier"><span class="tn">🎉</span><span class="tg">You won every prize!</span></div>' : ''}${tp.goals.map((g, i) => {
        if (!evOpen && i !== tp.given) return '';
        const r = FF.prizeFor(ev, i), [ic, txt] = taskText(B, g), got = i < tp.given; // (fame shown with the gems)
        return `<div class="tier${got ? ' got' : i === tp.given ? ' next' : ''}${r.star ? ' startier' : ''}"><span class="tn">${got ? '✅' : i + 1}</span><span class="tg">${ic} ${sized ? esc(txt) : fmt(g.n)}</span>
          <span class="tr">💎${r.gems}${r.fame ? ' 🌟' + r.fame : ''}${r.box ? ' ' + FF.BOXES[r.box].emoji : ''}${r.star ? ` ⭐${esc(star.name)}${r.star > 1 ? ' ×' + r.star : ''}` : ''}</span>
          ${i === tp.given ? `<span class="meter"><i id="tierMeter"></i></span><span class="eta" id="tierEta"></span>` : ''}</div>`;
      }).join('')}</div></div>
      <div class="panel away" id="awayInfo"></div>`;
  }
  const tm = $('tierMeter'); if (tm && tp.next) tm.style.width = FF.taskProgress(B, tp.next) * 100 + '%';
  const te = $('tierEta');
  if (te && tp.next) {
    const t = tp.next, need = coinsNeeded(B, t), sec = need > 0 ? etaSeconds(B, need) : 0;
    te.textContent = t.t === 'stars' ? starsText(B, t) : t.t === 'hype' ? `📣 ${B.hypes || 0} of ${t.n} times this event`
      : t.t === 'haul' ? `📣 ${fmt(B.hyped || 0)} so far. Only coins earned while Hype is on count`
      : isFinite(sec) && sec * 1000 > info.endsAt - Date.now() ? '⏱️ Not before the event ends at this speed: upgrade!' : etaText(B, need, t.t !== 'earn');
  }
  const left = $('evLeft'); if (left) left.textContent = fmtTime(info.endsAt - Date.now());
  const ar = FF.awayRate(S, B), ai = $('awayInfo');
  if (ai) ai.innerHTML = ar > 0 ? `🧢 Event coaches earn <b>🪙 ${fmt(ar)}</b>/sec while you're away.` : '🧢 Coaches work in events too!';
}

function claim(i) {
  const task = FF.tasksFor(S.level)[i];
  if (!FF.taskDone(S.main, task)) { pointAt(task); return; }
  const r = FF.claimTask(S, i); if (!r) return;
  toast(`✅ Task done! +💎${r.gems}` + (r.box ? ' and a 🎁 Locker Box!' : ''));
  save(); renderSide(true); renderTop();
}
function pointAt(task) {
  const B = S.main, toStar = (k) => FF.bCost(B, k, B.stations[k].lv, FF.nextMilestone(B.stations[k].lv) - B.stations[k].lv);
  const k = task.t === 'earn' ? B.stations.findIndex((st) => st.lv > 0 && !st.coach)
    : task.t === 'stars' ? B.stations.map((_, i) => i).filter((i) => B.stations[i].lv > 0).sort((a, b) => toStar(a) - toStar(b))[0] : task.s; // the cheapest next star
  const t = tiles[k >= 0 ? k : 0]; if (!t) return;
  t.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  t.el.classList.remove('flash'); void t.el.offsetWidth; t.el.classList.add('flash');
}
function winSeason() {
  const li = FF.levelInfo(S.level), r = FF.levelReward(S.level), unlockEvents = S.level + 1 === EVENTS_FROM;
  const free = FF.nextLevel(S).starters.map((id) => FF.CARD[id]);
  if (unlockEvents) FF.ensureEvent(S);
  save(); cloudPush(true);
  const ni = FF.levelInfo(S.level);
  const fresh = FF.joining(S.level), stars = FF.CARDS.filter((c) => FF.openAt(c) === S.level && S.level > 0 && !c.fast);
  sheet(`<div style="font-size:80px">🏆</div><h2>${esc(teamName())} ${li.sport.name} win the season!</h2>
    <p>You got <b>🏆 1 trophy</b>, <b>💎 ${r.gems}</b>, <b>🌟 ${r.fame} Fame</b> and a <b>${FF.BOXES[r.box].emoji} ${FF.BOXES[r.box].name}</b>!</p>
    <p>Next up: <b>Level ${S.level + 1}</b><br>${ni.sport.emoji} ${esc(teamName())} ${ni.sport.name} · ${ni.league.emoji} ${esc(ni.league.name)}</p>
    ${fresh.map((x) => `<p class="joins"><span>${x.emoji}</span><b>New: ${esc(x.name)}!</b></p>`).join('')}
    ${free.map((c) => `<p>🎁 <b>${esc(c.name)}</b> joins your team for free to help the ${kindName(c.station)}!</p>`).join('')}
    ${stars.length ? `<p>🧑‍🤝‍🧑 New in the boxes: <b>${stars.map((c) => esc(c.name)).join(', ')}</b></p>` : ''}
    ${unlockEvents ? '<p>🎉 <b>Events are open!</b> Tap the event tab above your stadium to play for extra prizes.</p>' : ''}
    ${lineupHTML(S.level)}
    <p class="soft">Your money makers start fresh, but your star athletes stay and make every level faster.</p>
    <button class="btn gold" data-close>▶️ Let's go!</button>`);
  buildField();
}

/* ───────── top bar ───────── */
function renderTop() {
  const now = Date.now(), B = board();
  $('coins').textContent = fmt(B.coins);
  $('gems').textContent = fmt(S.gems);
  $('fame').textContent = fmt(S.fame || 0);
  const hypeOn = now < S.hypeUntil, hypeReady = now >= S.hypeReadyAt;
  $('hypeBtn').classList.toggle('on', hypeOn);
  $('hypeBtn').classList.toggle('ready', !hypeOn && hypeReady);
  $('hypeLbl').textContent = hypeOn ? '×2 ' + fmtTime(S.hypeUntil - now) : hypeReady ? 'Hype!' : fmtTime(S.hypeReadyAt - now);
  $('hypebar').classList.toggle('hidden', !hypeOn);
  if (hypeOn) $('hypebar').textContent = `📣 HYPE! Double money for ${fmtTime(S.hypeUntil - now)}`;
  const boxes = (S.boxes.locker || 0) + (S.boxes.big || 0), free = now >= S.freeBoxAt;
  $('boxBadge').classList.toggle('hidden', !boxes && !free);
  $('boxBadge').textContent = boxes + (free ? 1 : 0);
  $('boxBtn').classList.toggle('ready', free || boxes > 0);
  $('boxLbl').textContent = free ? 'Free!' : boxes ? 'Open!' : fmtTime(S.freeBoxAt - now);
  $('buyMode').textContent = 'Buy ' + ({ 1: '×1', 10: '×10', next: '⭐ Next', max: 'MAX' })[S.buy];
  $('cloudDot').textContent = account.user ? (cloud.state === 'ok' ? '☁️' : cloud.state === 'missing' ? '💾' : cloud.state === 'offline' ? '📴' : '⏳') : '';
}

/* ───────── boxes ───────── */
function boxesSheet() {
  const now = Date.now(), free = now >= S.freeBoxAt;
  sheet(`<h2>🎁 Boxes</h2><p>Boxes have star athletes. They stay forever and boost your money makers in every level!</p>
    <div class="shoprow"><span class="se">⏰</span><div><b>Free box</b><small>${free ? 'Ready now!' : 'Next one in ' + fmtTime(S.freeBoxAt - now)}</small></div>
      <button class="btn green" data-free ${free ? '' : 'disabled'}>Get it</button></div>
    ${Object.entries(FF.BOXES).map(([kind, b]) => `<div class="shoprow"><span class="se">${b.emoji}</span><div><b>${b.name} ×${S.boxes[kind] || 0}</b><small>${b.cards + FF.perkLevel(S, 'scout')} athletes${kind === 'big' ? ', more rare stars' : ''}</small></div>
      <button class="btn gold" data-openbox="${kind}" ${S.boxes[kind] > 0 ? '' : 'disabled'}>Open</button></div>`).join('')}
    <p class="soft">Get more boxes from season tasks, winning seasons, events and the 🛒 Shop.</p>`, 'boxes');
}
const sportEmoji = (c) => FF.SPORTS[c.sport != null ? c.sport : c.look].emoji;
function jersey(c) {
  return `<div class="jwrap"><div class="jersey" style="--jc:${c.color};--ji:${c.ink}"><span>${c.num}</span></div><i>${sportEmoji(c)}</i></div>`;
}
function athleteCard(c, extra = '', cls = '', style = '') {
  return `<div class="cardx ${cls}" style="--rc:${FF.RARITY[c.rarity].color};${style}">${extra}${jersey(c)}
    <b>${esc(c.name)}</b><small>${esc(c.team)} · ${esc(c.pos)}</small><small class="rar">${c.hof ? '🌟 Hall of Fame' : FF.RARITY[c.rarity].name}</small>`;
}
function openBoxUI(kind) {
  const got = FF.openBox(S, kind); if (!got) return;
  save();
  const b = FF.BOXES[kind];
  sheet(`<div style="font-size:64px">${b.emoji}</div><h2>${b.name}!</h2><div class="cards">${got.map((g, i) => {
    const c = FF.CARD[g.id], tag = g.isNew ? '<span class="tag">NEW!</span>' : g.levelUp ? `<span class="tag" style="background:#2b8a3e">LEVEL ${g.level}!</span>` : '';
    return athleteCard(c, tag, 'reveal', `animation-delay:${i * 0.2}s`) + `<small>${boostText(c, g.level)}</small></div>`;
  }).join('')}</div>
    ${S.boxes[kind] > 0 ? `<button class="btn gold" data-openbox="${kind}">Open another (${S.boxes[kind]})</button>` : ''}
    <button class="btn" data-close>👍 Nice!</button>`, 'reveal');
  renderTop(); renderTiles();
}
// (the snack stand changes with the sport, so it shows this season's snack)
const kindName = (id) => { const x = FF.KIND[id]; return `${x.emoji} ${x.name}`; };
// What an athlete does, in words: "🛋️ VIP Suites +50% · +100% in 🏀 seasons" (athletes add up, so it's a plus, not a times)
const plus = (x) => `+${fmt(Math.round((x - 1) * 100))}%`;
// ⚡ The money makers that take turns in a spot of the line-up (the ones the player has seen so far).
const runSecs = (t) => (t < 10 ? `${Math.round(t * 10) / 10}s` : fmtTime(t * 1000));
const spotKinds = (k) => FF.KINDS[k].filter((x) => x.from <= Math.max(S.level, 0)).map((x) => x.emoji).join('');
function speedText(c, lv) {
  const x = `⚡ Speed ${plus(FF.speedBoost(c, Math.max(1, lv)))}`;
  return c.spot == null ? `${x}: all money makers <span class="home">· every season and event</span>`
    : `${x}: money maker #${c.spot + 1} (${spotKinds(c.spot)}) <span class="home">· every season and event</span>`;
}
function boostText(c, lv) {
  if (c.fast) return speedText(c, lv);
  lv = Math.max(1, lv);
  const away = FF.cardBoost(c, lv, null), home = FF.cardBoost(c, lv, c.sport);
  const what = c.station ? kindName(c.station) : '✨ All money makers';
  return c.sport != null ? `${what} ${plus(away)} <span class="home">· ${plus(home)} in ${FF.SPORTS[c.sport].emoji} seasons</span>` : `${what} ${plus(away)} <span class="home">· every season and event</span>`;
}
// What one more copy of this athlete does on the board you're playing: how many copies the next level needs, and what that's worth.
const pct = (x) => (x >= 2 ? `×${xs(x)}` : `+${x < 1.1 ? +((x - 1) * 100).toFixed(1) : Math.round((x - 1) * 100)}%`);
function nextPlays(c) { // the next season one of theirs is in the line-up
  for (let L = S.level + 1; L < S.level + 40; L++) if (c.station ? FF.itemsOf({ L }).slice(0, FF.stationCount(L)).includes(c.station) : c.spot == null || c.spot < FF.stationCount(L)) return L + 1;
  return null;
}
const helpsAt = (B, c, k) => (c.fast ? c.spot == null || c.spot === k : !c.station || c.station === FF.itemsOf(B)[k]);
function gainText(c) {
  const B = board(), have = S.cards[c.id] || 0, lv = FF.cardLevel(have), need = FF.cardCopiesForNext(have), where = B.event ? 'event' : 'season';
  if (!need) return '<small class="gain">⭐ MAX level</small>';
  const ks = B.stations.map((_, k) => k).filter((k) => helpsAt(B, c, k)), more = need - have, prev = FF.CARD_LEVELS[lv - 1] || 0;
  const bar = have ? `<div class="meter"><i style="width:${(have - prev) / (need - prev) * 100}%"></i></div>` : '';
  const steps = !have ? '1 copy gets level 1' : more === 1 ? `1 more copy gets level ${lv + 1}` : `${more} more copies get level ${lv + 1} (you have ${have} of ${need})`;
  let what;
  if (!ks.length) { const L = nextPlays(c); what = `<span class="no">😴 No help this ${where}${L ? `. Next: level ${L}` : ''}</span>`; }
  else {
    const now = FF.boardBoosts(S, B), then = FF.boardBoosts({ ...S, cards: { ...S.cards, [c.id]: need } }, B), id = FF.STATIONS[ks[0]].id;
    const x = c.fast ? then.speed[ks[0]] / now.speed[ks[0]] : then.mult[id] / now.mult[id], s = FF.stationInfo(B, ks[0]);
    const who = ks.length > 1 ? 'all money makers' : `${s.emoji} ${esc(s.name)}`;
    what = x < 1.0005 ? `<span class="no">⚡ ${who} already at top speed</span>` : `<span class="${more === 1 ? 'yes' : 'no'}">${more === 1 ? '✅' : `No boost from 1 copy yet. At level ${lv + 1},`} ${who} ${c.fast ? 'runs' : 'earns'} ${pct(x)}${c.fast ? ' faster' : ks.length > 1 ? ' or so' : ` (×${xs(now.mult[id])} → ×${xs(then.mult[id])})`} this ${where}</span>`;
  }
  return `<small class="gain">🃏 ${steps}</small>${bar}<small class="gain">${what}</small>`;
}
function howAthletes() {
  return `<details class="explain"><summary>❓ How do athletes work?</summary><ul>
    <li>Each athlete makes <b>one money maker</b> earn more, in every season, forever. <b>+50%</b> means half as many coins again. Boosts <b>add up</b>: +50% and +100% together are +150%, or ×2.5.</li>
    <li>The bigger the star, the rarer the card. Every money maker has 🟠 epic, 🟣 rare and 🔵 common athletes. At least half of each box are athletes who help <b>this season</b>.</li>
    <li>In seasons of <b>their own sport</b> the boost is bigger (the green part).</li>
    <li>Legends, 🌟 Hall of Famers and event stars boost <b>all</b> money makers.</li>
    <li><b>Copies level them up</b>: level 2 needs 3 copies in all, level 3 needs 6, level 4 needs 10… Each level adds the same again to the boost.</li>
    <li>Get athletes from 🎁 boxes, 💎 today's deals in the 🛒 Shop, or <b>sign the one you want</b> with 🌟 Fame (from winning seasons and event prizes).</li>
    <li>Money makers <b>take turns</b> from season to season and event to event, so a wide team beats one with a single star. 📋 shows who helps right now.</li>
    <li>New kinds of money maker join as you go, each with <b>its own athletes</b>, who are 🔒 until then, and one of them joins you for free. Each event brings a new legend every few weeks.</li>
    <li>In events, boosts are toned down so they stay a challenge.</li>
    <li>Each season is sized a little to the team that starts it, so it stays a challenge. A stronger team still gets through it faster, and athletes you add during a season count in full.</li>
    <li>⚡ <b>Speedsters</b> don't add coins: they make money makers <b>run faster</b>, so the coins come more often. Each speeds up one spot in the line-up (#1 is the first money maker, whichever kind is there); speed legends speed up all of them. Get them from the ⚡ deal in the 🛒 Shop or sign them with 🌟 Fame. ⚡ Fast Lanes in the Shop speeds up everything too. A run can get up to ${FF.SPEED_MAX} times as fast.</li></ul></details>`;
}
let rosterTab = 'now', rosterK = null; // rosterK: only the athletes who help this money maker (its place on the board)
function rosterSheet() {
  const owned = FF.athletesOwned(S), B = board(), sport = sportOfBoard(B), mults = FF.boardMults(S, B);
  const tabs = [['now', B.event ? '📋 This event' : '📋 This season'], ['all', '⭐ All'], ...FF.SPORTS.map((s, i) => [String(i), s.emoji]), ['event', '🎉'], ['fast', '⚡']];
  const playing = FF.itemsOf(B).slice(0, B.stations.length);
  if (rosterTab !== 'now' || rosterK >= B.stations.length) rosterK = null;
  const one = rosterK != null ? FF.stationInfo(B, rosterK) : null;
  const list = FF.CARDS.filter((c) => one ? helpsAt(B, c, rosterK) && (c.station || S.level >= FF.openAt(c)) : rosterTab === 'all' || (rosterTab === 'now' ? playing.includes(c.station) || (c.fast ? (c.spot == null || c.spot < B.stations.length) && S.cards[c.id] : !c.station && S.cards[c.id])
    : rosterTab === 'event' ? c.special : rosterTab === 'fast' ? c.fast : String(c.sport) === rosterTab));
  const order = { legendary: 0, epic: 1, rare: 2, common: 3 };
  const only = (c) => (c.station || (c.fast && c.spot != null) ? 0 : 1); // with one picked, its own athletes come before those who help everything
  list.sort((a, b) => (one ? (S.cards[b.id] ? 1 : 0) - (S.cards[a.id] ? 1 : 0) || only(a) - only(b) : 0) || (FF.openAt(a) - FF.openAt(b)) || ((S.cards[b.id] ? 1 : 0) - (S.cards[a.id] ? 1 : 0)) || (order[a.rarity] - order[b.rarity]));
  // where each money maker's boost comes from, this season
  const mine = FF.CARDS.filter((c) => FF.cardLevel(S.cards[c.id] || 0) > 0), mk = FF.perkLevel(S, 'money'), fl = FF.perkLevel(S, 'speed'), speeds = FF.boardSpeeds(S, B);
  const rows = B.stations.map((_, k) => {
    const s = FF.stationInfo(B, k), id = FF.STATIONS[k].id, kind = FF.itemsOf(B)[k], from = mine.filter((c) => !c.fast && (c.station === kind || !c.station))
      .map((c) => ({ c, x: FF.cardBoost(c, FF.cardLevel(S.cards[c.id]), sport) })).sort((a, b) => b.x - a.x);
    const fast = mine.filter((c) => c.fast && (c.spot == null || c.spot === k)).map((c) => ({ c, x: FF.speedBoost(c, FF.cardLevel(S.cards[c.id])) })).sort((a, b) => b.x - a.x);
    const sp = speeds[k], why = [...fast.map(({ c, x }) => `${esc(c.name)} ${plus(x)}`), ...(fl ? [`⚡ Fast Lanes +${10 * fl}%`] : [])];
    return `<div class="brow"><span class="bn">${s.emoji} ${esc(s.name)}</span><b>×${xs(mults[id])}</b>
      <small>${from.length || mk ? [...from.map(({ c, x }) => `${esc(c.name)} ${plus(x)}`), ...(mk ? [`📈 Marketing ×${xs(1 + 0.2 * mk)}`] : [])].join(' · ') : 'No athletes yet'}</small>
      ${sp > 1.001 || why.length ? `<small class="bspeed">⚡ Runs <b>×${xs(sp)}</b> as fast (${runSecs(FF.runTime(B, k))} → ${runSecs(FF.runTime(B, k, S, speeds))})${why.length ? ': ' + why.join(' · ') : ''}${sp >= FF.SPEED_MAX - 1e-9 ? ' · ⚡ top speed!' : ''}</small>` : ''}</div>`;
  }).join('');
  sheet(`<h2>🧑‍🤝‍🧑 Team Roster</h2><p>You have <b>${owned} of ${FF.CARDS.length}</b> star athletes · 🌟 <b>${fmt(S.fame || 0)}</b> Fame to sign more.</p>
    ${howAthletes()}
    <details class="explain"><summary>🚀 Boosts this ${sport != null ? FF.SPORTS[sport].emoji + ' ' + FF.SPORTS[sport].name + ' season' : 'event'}: what each money maker earns extra</summary>
      <p class="soft">Money makers multiply their coins by this, and ⚡ speed makes each run quicker. The athletes' boosts add up, then 📈 Marketing multiplies them.${B.size ? ' ⚖️ Events are sized to your team, so the totals here are toned down.' : ''}</p><div class="brows">${rows}</div></details>
    <div class="rtabs">${tabs.map(([id, label]) => `<button class="${rosterTab === id ? 'on' : ''}" data-rtab="${id}">${label}</button>`).join('')}</div>
    ${rosterTab === 'now' ? `<p class="soft">👇 Tap a money maker to see who helps it:</p>
    <div class="rtabs picks">${B.stations.map((_, k) => { const s = FF.stationInfo(B, k); return `<button class="${rosterK === k ? 'on' : ''}" data-rk="${k}" aria-pressed="${rosterK === k}">${s.emoji}<small>${esc(s.name)}</small></button>`; }).join('')}</div>
    ${one ? `<p class="helps">${one.emoji} <b>${esc(one.name)}</b>: ${list.filter((c) => S.cards[c.id]).length} of ${list.length} helpers on your team · earns <b>×${xs(mults[FF.STATIONS[rosterK].id])}</b>${speeds[rosterK] > 1.001 ? ` · ⚡×${xs(speeds[rosterK])}` : ''}</p>` : ''}` : ''}
    <div class="cards">${list.map((c) => {
      const copies = S.cards[c.id] || 0, lv = FF.cardLevel(copies);
      const price = FF.scoutPrice(c), shut = S.level < FF.openAt(c), sign = FF.canScout(c, S)
        ? `<button class="scoutbtn fame" data-scout="${c.id}" ${(S.fame || 0) >= price ? '' : 'disabled'}>✍️ Sign · 🌟${price}</button>` : '';
      if (!copies) {
        const how = shut ? `🔒 Joins at level ${FF.openAt(c) + 1}${c.station ? ' with the ' + kindName(c.station) : ''}` : c.special ? `🎉 Win in ${FF.EVENTS.find((e) => e.id === c.event).name}` : c.hof ? '🌟 Hall of Fame: sign with Fame only' : c.fast ? '⚡ In the Shop\'s daily ⚡ deal, or sign:' : '🎁 In boxes, or sign:';
        return `<div class="cardx unowned" style="--rc:${c.hof ? '#e64980' : FF.RARITY[c.rarity].color}">${jersey(c)}<b>${esc(c.name)}</b><small>${esc(c.team)} · ${esc(c.pos)}</small>
          <small class="rar">${c.hof ? '🌟 Hall of Fame' : FF.RARITY[c.rarity].name}</small><small>${boostText(c, 1)}</small>${shut || rosterTab !== 'now' ? '' : gainText(c)}<small class="how">${how}</small>${sign}</div>`;
      }
      return athleteCard(c, `<span class="tag lv">Level ${lv}</span>`) + `<small>${boostText(c, lv)}</small>${gainText(c)}${sign}</div>`;
    }).join('')}</div>`, 'roster');
}

/* ───────── franchise ───────── */
// A season's money makers in a row; ones the team had last season are plain, the rest stand out.
function lineupHTML(L) {
  const B = { L }, now = FF.itemsOf(B).slice(0, FF.stationCount(L)), was = L > 0 ? FF.itemsOf({ L: L - 1 }) : now;
  return `<div class="lineup">${now.map((id, k) => { const s = FF.stationInfo(B, k); return `<span class="${was[k] !== id ? 'swap' : ''}" title="${esc(s.name)}">${s.emoji}<small>${esc(s.name)}</small></span>`; }).join('')}</div>`;
}
// 🗺️ What's coming: the next seasons' line-ups, and every kind of money maker with the level it joins.
function roadHTML() {
  const kinds = Object.values(FF.KIND), have = kinds.filter((x) => x.from <= S.level), next = kinds.filter((x) => x.from > S.level).sort((a, b) => a.from - b.from);
  return `<h3>🗺️ The road ahead</h3>
    <p class="soft">The line-up changes every season. Highlighted ones are different from the season before.</p>
    ${[1, 2, 3].map((d) => { const L = S.level + d, li = FF.levelInfo(L), nw = FF.joining(L)[0]; return `<div class="road"><b>${li.sport.emoji} Level ${L + 1}${nw ? ` · ✨ ${esc(nw.name)} joins` : ''}</b>${lineupHTML(L)}</div>`; }).join('')}
    <details class="explain"><summary>🏗️ Money makers: ${have.length} of ${kinds.length}</summary><div class="kinds">${[...have, ...next].map((x) => {
      const mine = FF.CARDS.filter((c) => c.station === x.id), got = mine.filter((c) => S.cards[c.id]).length, open = x.from <= S.level;
      return `<div class="${open ? '' : 'shut'}"><span>${x.emoji}</span><div><b>${esc(x.name)}</b><small>${open ? `🧑‍🤝‍🧑 ${got} of ${mine.length} athletes` : `🔒 Level ${x.from + 1} · ${mine.length} new athletes`}</small></div></div>`; }).join('')}</div></details>`;
}
function franchiseSheet() {
  const won = FF.seasonsBySport(S);
  sheet(`<h2>🏢 ${esc(teamName())}</h2><p>Your franchise has a team in every sport. Each season you win moves the next team up a league.</p>
    <div class="franchise">${FF.SPORTS.map((sp, i) => {
      // the next level of this sport
      let L = S.level; while (L % 5 !== i) L++;
      const lg = FF.leagueOf(L), now = S.level % 5 === i;
      return `<div class="frow${now ? ' now' : ''}"><span class="fe">${sp.emoji}</span><div><b>${esc(teamName())} ${sp.name}</b><small>${lg.emoji} ${esc(lg.name)}${now ? ' · playing now' : ` · next at level ${L + 1}`}</small></div>
        <span class="fw">🏆 ${won[i]}</span></div>`;
    }).join('')}</div>
    <div class="stats"><span>🏟️ Level <b>${S.level + 1}</b></span><span>🏆 <b>${S.trophies}</b> seasons won</span><span>🧑‍🤝‍🧑 <b>${FF.athletesOwned(S)}</b> athletes</span><span>🎉 <b>${S.eventsPlayed || 0}</b> events</span></div>
    ${roadHTML()}
    <button class="btn" data-rename>✏️ Rename franchise</button>`, 'franchise');
}
function renameSheet(first) {
  const f = S.franchise;
  sheet(`<div style="font-size:64px">🏢</div><h2>${first ? 'Name your franchise' : 'Rename your franchise'}</h2>
    <p>Every team you own uses this name, in all five sports.</p>
    <div class="namerow"><input id="fCity" maxlength="20" value="${esc(f.city)}" aria-label="City"><input id="fMascot" maxlength="16" value="${esc(f.mascot)}" aria-label="Team name"></div>
    <button class="btn grey" data-dice>🎲 Random</button><button class="btn gold" data-namedone>✅ Done</button>`, 'rename');
}

/* ───────── shop ───────── */
let shopTab = 'gems';
function shopSheet() {
  const B = board(), warp = FF.awayRate(S, B) * FF.WARP.hours * 3600, now = Date.now(), fame = S.fame || 0;
  const tabs = `<div class="rtabs"><button class="${shopTab === 'gems' ? 'on' : ''}" data-stab="gems">💎 Gems ${fmt(S.gems)}</button>
    <button class="${shopTab === 'fame' ? 'on' : ''}" data-stab="fame">🌟 Fame ${fmt(fame)}</button></div>`;
  if (shopTab === 'fame') {
    sheet(`<h2>🛒 Shop</h2>${tabs}<p>🌟 <b>Fame</b> comes from winning seasons and event prizes. Spend it on upgrades that last forever, or to sign the athletes you want.</p>
      <h3>🏢 Front office</h3>
      ${FF.PERKS.map((p) => { const lv = FF.perkLevel(S, p.id), price = FF.perkPrice(S, p.id);
        return `<div class="shoprow"><span class="se">${p.emoji}</span><div><b>${p.name} ${lv ? '· level ' + lv : ''}</b><small>${lv ? 'Now: ' + p.text(lv) + '. ' : ''}${price != null ? 'Next: ' + p.text(lv + 1) : 'All done!'}</small></div>
          ${price != null ? `<button class="btn famebtn" data-perk="${p.id}" ${fame >= price ? '' : 'disabled'}>🌟 ${fmt(price)}</button>` : '<span class="maxed">⭐ MAX</span>'}</div>`; }).join('')}
      <h3>✍️ Sign athletes</h3>
      <div class="shoprow"><span class="se">🧑‍🤝‍🧑</span><div><b>Pick the star you want</b><small>One copy: common 🌟${FF.SCOUT.common}, rare 🌟${FF.SCOUT.rare}, epic 🌟${FF.SCOUT.epic}, legend 🌟${FF.SCOUT.legendary}. 🌟 Hall of Famers (🌟${FF.SCOUT.hof}) can only be signed, never found in boxes. So can ⚡ speedsters, who make money makers run faster.</small></div>
        <button class="btn" data-roster>Roster</button></div>`, 'shop');
    return;
  }
  const deals = FF.dealsFor(FF.dealDay(now), S.level), nextDay = (FF.dealDay(now) + 1) * 86400e3;
  sheet(`<h2>🛒 Shop</h2>${tabs}<p>Earn 💎 gems from tasks, seasons and event prizes.</p>
    <h3>📅 Today's deals <small class="soft">new in ${fmtTime(nextDay - now)}</small></h3>
    <p class="soft">Each deal is <b>1 copy</b>. ✅ helps what you're playing right now. The ⚡ one makes money makers run faster.</p>
    <div class="cards">${deals.map((d, i) => { const c = FF.CARD[d.id], have = S.cards[c.id] || 0, got = FF.dealBought(S, i, now);
      return athleteCard(c, have ? `<span class="tag lv">Have level ${FF.cardLevel(have)}</span>` : '<span class="tag">NEW</span>') + `<small>${boostText(c, Math.max(1, FF.cardLevel(have)))}</small>${gainText(c)}
        <button class="scoutbtn" data-deal="${i}" ${got || S.gems < d.price ? 'disabled' : ''}>${got ? '✅ Bought' : '💎 ' + d.price}</button></div>`; }).join('')}</div>
    <h3>🎁 Boxes</h3>
    ${Object.entries(FF.BOXES).map(([kind, b]) => `<div class="shoprow"><span class="se">${b.emoji}</span><div><b>${b.name}</b><small>${b.cards + FF.perkLevel(S, 'scout')} random star athletes</small></div>
      <button class="btn gold" data-buybox="${kind}" ${S.gems >= b.price ? '' : 'disabled'}>💎 ${b.price}</button></div>`).join('')}
    <h3>⚡ Boosts</h3>
    <div class="shoprow"><span class="se">⏩</span><div><b>Time Warp${B.event ? ' (event)' : ''}</b><small>Get 1 hour of coach money right now${warp > 0 ? ': 🪙 ' + fmt(warp) : ' (hire a coach first)'}</small></div>
      <button class="btn" data-warp ${S.gems >= FF.WARP.gems && warp > 0 ? '' : 'disabled'}>💎 ${FF.WARP.gems}</button></div>`, 'shop');
}

/* ───────── leaderboard ───────── */
async function leaderboardSheet() {
  sheet('<h2>🏆 Leaderboard</h2><p>⏳ Loading…</p>', 'board');
  let rows = null, err = '';
  if (!sb) err = 'The leaderboard isn\'t set up on this site.';
  else {
    try { const { data, error } = await sb.rpc('franchise_frenzy_leaderboard'); if (error) throw error; rows = data || []; }
    catch (e) { err = missingFn(e) ? 'The leaderboard needs a grown-up to run franchise-frenzy/supabase/franchise_frenzy.sql in Supabase.' : 'Couldn\'t reach the leaderboard. Check the internet.'; }
  }
  if (sheetKind !== 'board') return;
  if (err) { sheet(`<h2>🏆 Leaderboard</h2><p>${esc(err)}</p>`, 'board'); return; }
  wantAvatars(rows.map((r) => r.id));
  const me = account.user?.id;
  sheet(`<h2>🏆 Leaderboard</h2><p>Ranked by level.${account.user ? '' : ' <b>Sign in</b> on the start screen to get on it!'}</p>
    <div class="lb">${rows.length ? rows.map((r, i) => `<div class="lbrow${r.id === me ? ' me' : ''}"><span class="rk">${['🥇', '🥈', '🥉'][i] || i + 1}</span>
      <span class="av">${avatarHTML(r.id, '🙂', '100%')}</span><div><b>${esc(r.name)}</b><small>${esc(r.franchise || '')}</small></div>
      <span class="lv">Level <b>${r.level}</b><small>🧑‍🤝‍🧑 ${r.athletes} · 🎉 ${r.events}</small></span></div>`).join('') : '<p>Nobody yet. Be the first!</p>'}</div>
    <a class="btn grey" href="../stats/" style="display:inline-flex;align-items:center;text-decoration:none">📊 All games' leaderboard</a>`, 'board');
}
// Everyone's prizes in this event (goals are sized to each player's level, so it's fair to compare).
async function eventBoardSheet() {
  const ev = S.event, info = FF.eventInfo(ev.slot);
  sheet(`<h2>${info.def.emoji} ${esc(info.def.name)}</h2><p>⏳ Loading…</p>`, 'evboard');
  save(); await cloudPush(true);
  let rows = null, err = '';
  if (!sb) err = 'The leaderboard isn\'t set up on this site.';
  else {
    try { const { data, error } = await sb.rpc('franchise_frenzy_event_leaderboard', { p_slot: ev.slot }); if (error) throw error; rows = data || []; }
    catch (e) { err = missingFn(e) ? 'The event leaderboard needs a grown-up to run franchise-frenzy/supabase/franchise_frenzy.sql in Supabase again.' : 'Couldn\'t reach the leaderboard. Check the internet.'; }
  }
  if (sheetKind !== 'evboard') return;
  if (err) { sheet(`<h2>${info.def.emoji} ${esc(info.def.name)}</h2><p>${esc(err)}</p>`, 'evboard'); return; }
  wantAvatars(rows.map((r) => r.id));
  const me = account.user?.id;
  sheet(`<h2>${info.def.emoji} ${esc(info.def.name)}</h2><p>Who has won the most prizes this event. Ends in ${fmtTime(info.endsAt - Date.now())}.${account.user ? '' : ' <b>Sign in</b> on the start screen to get on it!'}</p>
    <div class="lb">${rows.length ? rows.map((r, i) => `<div class="lbrow${r.id === me ? ' me' : ''}"><span class="rk">${['🥇', '🥈', '🥉'][i] || i + 1}</span>
      <span class="av">${avatarHTML(r.id, '🙂', '100%')}</span><div><b>${esc(r.name)}</b><small>${esc(r.franchise || '')} · level ${r.level}</small></div>
      <span class="lv"><b>${Math.floor(r.score)}</b> of ${FF.eventPrizes(ev.slot)} prizes<small>${Math.round((r.score % 1) * 100)}% to the next</small></span></div>`).join('') : '<p>Nobody yet. Be the first!</p>'}</div>`, 'evboard');
}
onAvatars(() => { if (sheetKind === 'evboard') eventBoardSheet(); if (sheetKind === 'board') leaderboardSheet(); if (!playing) updateStart(); });

function howSheet() {
  sheet(`<h2>❓ How to play</h2>
    <div class="shoprow"><span class="se">👆</span><div><b>Tap</b><small>Tap a money maker to earn coins.</small></div></div>
    <div class="shoprow"><span class="se">⬆️</span><div><b>Upgrade</b><small>Spend coins to earn more. Every ⭐ milestone doubles the money. Change how many you buy with the Buy button.</small></div></div>
    <div class="shoprow"><span class="se">🔓</span><div><b>New money makers</b><small>They open one by one over the season. Each one earns way more than the ones before, so it takes over. From level ${Math.min(...Object.values(FF.KIND).filter((x) => x.from).map((x) => x.from)) + 1} on, new kinds join and the line-up changes every season.</small></div></div>
    <div class="shoprow"><span class="se">🧢</span><div><b>Coaches</b><small>Hire a coach and it runs by itself, even when the game is closed (up to 12 hours).</small></div></div>
    <div class="shoprow"><span class="se">📋</span><div><b>Seasons</b><small>Finish every task to win the season. ⏱️ shows about how long a task or event prize will take at your speed right now. Your franchise moves to the next sport and, every 5 levels, a bigger league. It never ends!</small></div></div>
    <div class="shoprow"><span class="se">🧑‍🤝‍🧑</span><div><b>Star athletes</b><small>${FF.CARDS.length} real stars from 🎁 boxes, 💎 deals and 🌟 signing. They stay forever and boost a money maker in every level (+50% = half as many coins again), more in their own sport. Copies level them up. New ones join all the way to level ${Math.max(...FF.CARDS.map(FF.openAt)) + 1}. The 🧑‍🤝‍🧑 Roster explains it all.</small></div></div>
    <div class="shoprow"><span class="se">⚡</span><div><b>Speed</b><small>⚡ Speedster athletes and the ⚡ Fast Lanes upgrade make money makers run faster, so coins come more often. Find them in the 🛒 Shop.</small></div></div>
    <div class="shoprow"><span class="se">🌟</span><div><b>Fame</b><small>Win seasons and event prizes for Fame. Spend it in the 🛒 Shop on front-office upgrades that last forever, or to sign the exact athlete you want (🌟 Hall of Famers can only be signed).</small></div></div>
    <div class="shoprow"><span class="se">💎</span><div><b>Gems</b><small>Buy boxes, a Time Warp, or one of today's 3 athlete deals in the 🛒 Shop.</small></div></div>
    <div class="shoprow"><span class="se">🎉</span><div><b>Events</b><small>From level 3 there's always an event, 3½ days each on the same schedule for everyone, with its own stadium and line-up of money makers, 12 challenges, a legend to win, and its own leaderboard. Events are sized to your team, so they stay a challenge.</small></div></div>
    <div class="shoprow"><span class="se">📣</span><div><b>Hype</b><small>Double money for 1 hour, every 4 hours. No ads, ever.</small></div></div>
    <div class="shoprow"><span class="se">🔑</span><div><b>Sign in</b><small>Save your franchise to your account, play on any device, and get on the 🏆 leaderboard.</small></div></div>
    <p>The first levels are quick. Later ones take days, so check in often! 🏆</p>
    <button class="btn gold" data-close>👍 Got it</button>`);
}

/* ───────── taps ───────── */
const pops = {};
function pop(k, amount) {
  const t = tiles[k]; if (!t || t.state !== 'open') return;
  const now = performance.now(); if (pops[k] && now - pops[k] < 500) return; pops[k] = now;
  const p = document.createElement('div'); p.className = 'pop'; p.textContent = '+🪙' + fmt(amount);
  p.style.left = (35 + Math.random() * 30) + '%'; p.style.top = '78px';
  t.el.appendChild(p); setTimeout(() => p.remove(), 900);
}
// The buttons that change the franchise (see S.act).
const ACTS = ['tap', 'buy', 'hire', 'open', 'claim', 'win', 'namedone', 'scout', 'perk', 'deal', 'free', 'openbox', 'buybox', 'warp'];
const form = { name: '', pin: '', msg: '', show: false };
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button,[data-task]'); if (!b || b.disabled) return;
  const d = b.dataset, B = board();
  if (practice && b.closest('.jgc')) return;   // the tip box's own buttons
  if (practice && !practiceAllows(d, b.id)) return;
  if (practice && b.id === 'menuBtn') { coach.exit(); return; }
  if (!practice && (ACTS.some((x) => d[x] != null) || b.id === 'hypeBtn' || b.id === 'buyMode')) { S.act = Date.now(); dirty = true; }
  if (d.tap != null) { if (FF.tap(B, +d.tap)) renderTiles(); return; }
  if (d.buy != null) { if (FF.buy(S, B, +d.buy)) { renderTiles(); renderSide(); renderTop(); } return; }
  if (d.hire != null) { if (FF.hire(S, B, +d.hire)) { toast('🧢 Coach hired! It runs by itself now.'); save(); renderTiles(); renderSide(); renderTop(); } return; }
  if (d.open != null) { if (FF.buy(S, B, +d.open, 1)) { toast(`🎉 ${FF.stationInfo(B, +d.open).name} is open!`); save(); renderTiles(true); renderSide(); renderTop(); } return; }
  if (d.claim != null) { claim(+d.claim); return; }
  if (d.task != null) { pointAt(FF.tasksFor(S.level)[+d.task]); return; }
  if (d.win != null) { winSeason(); return; }
  if (d.franchise != null) { franchiseSheet(); return; }
  if (d.evfold != null) { evOpen = !evOpen; renderSide(true); return; }
  if (d.evlb != null) { eventBoardSheet(); return; }
  if (d.rename != null) { renameSheet(false); return; }
  if (d.dice != null) { $('fCity').value = FF.CITIES[Math.floor(Math.random() * FF.CITIES.length)]; $('fMascot').value = FF.MASCOTS[Math.floor(Math.random() * FF.MASCOTS.length)]; return; }
  if (d.namedone != null) {
    const city = $('fCity').value.trim().replace(/\s+/g, ' ').slice(0, 20), mascot = $('fMascot').value.trim().replace(/\s+/g, ' ').slice(0, 16);
    S.franchise = { city: city || S.franchise.city, mascot: mascot || S.franchise.mascot, named: true };
    save(); closeSheet(); toast(`🏢 Welcome, ${teamName()}!`); if (playing) buildField(); updateStart(); return;
  }
  if (d.rtab) { rosterTab = d.rtab; rosterK = null; keepScroll(rosterSheet); return; }
  if (d.rk != null) { rosterK = rosterK === +d.rk ? null : +d.rk; keepScroll(rosterSheet); return; }
  if (d.stab) { shopTab = d.stab; shopSheet(); return; }
  if (d.roster != null) { rosterSheet(); return; }
  if (d.scout) { const c = FF.CARD[d.scout]; if (FF.scout(S, d.scout)) { save(); toast(`✍️ You signed ${c.name}!`); keepScroll(rosterSheet); renderTop(); renderTiles(); } return; }
  if (d.perk) { const p = FF.PERK[d.perk]; if (FF.buyPerk(S, d.perk)) { save(); toast(`${p.emoji} ${p.name}: ${p.text(FF.perkLevel(S, d.perk))}!`); keepScroll(shopSheet); renderTop(); renderTiles(); renderSide(true); } return; }
  if (d.deal != null) { const c = FF.CARD[FF.dealsFor(FF.dealDay(Date.now()), S.level)[+d.deal].id]; if (FF.buyDeal(S, +d.deal)) { save(); toast(`🤝 ${c.name} joined your team!`); keepScroll(shopSheet); renderTop(); renderTiles(); } return; }
  if (d.free != null) { if (FF.claimFreeBox(S)) { save(); openBoxUI('locker'); } return; }
  if (d.openbox) { openBoxUI(d.openbox); return; }
  if (d.buybox) { if (FF.buyBox(S, d.buybox)) { save(); openBoxUI(d.buybox); } return; }
  if (d.warp != null) { const c = FF.timeWarp(S, B); if (c) { save(); closeSheet(); toast(`⏩ Whoosh! +🪙 ${fmt(c)}`); renderTop(); renderSide(); } return; }
  if (d.view) { view = d.view; buildField(); return; }
  switch (b.id) {
    case 'buyMode': { const m = [1, 10, 'next', 'max']; S.buy = m[(m.indexOf(S.buy) + 1) % m.length]; renderTop(); renderTiles(); break; }
    case 'hypeBtn': if (FF.startHype(S)) { save(); toast(`📣 HYPE! Double money for ${fmtTime(FF.hypeLength(S))}!`); renderTop(); }
      else toast(Date.now() < S.hypeUntil ? '📣 Hype is on: double money!' : `📣 Hype is ready again in ${fmtTime(S.hypeReadyAt - Date.now())}`); break;
    case 'boxBtn': boxesSheet(); break;
    case 'rosterBtn': rosterSheet(); break;
    case 'shopBtn': shopSheet(); break;
    case 'rankBtn': case 'rankBtn2': leaderboardSheet(); break;
    case 'menuBtn': save(); cloudPush(); showStart(); break;
    case 'playBtn': startPlaying(); break;
    case 'learnBtn': startPractice(); break;
    case 'howBtn': howSheet(); break;
    case 'franchiseBtn': franchiseSheet(); break;
    case 'resetBtn': resetGame(); break;
    case 'showSignIn': form.show = true; form.msg = ''; updateStart(); break;
    case 'hideSignIn': form.show = false; form.msg = ''; updateStart(); break;
    case 'signOutBtn': save(); await cloudPush(true); await signOut(); switchedUser(); toast('👋 Signed out'); break;
    case 'avatarBtn': if (await openAvatarBuilder()) updateStart(); break;
    case 'signInBtn': case 'newAccountBtn': doSignIn(b.id === 'newAccountBtn'); break;
  }
});
document.addEventListener('input', (e) => { if (e.target.id === 'acName') form.name = e.target.value; if (e.target.id === 'acPin') form.pin = e.target.value; });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.id === 'acName' || e.target.id === 'acPin')) doSignIn(false); });
async function doSignIn(create) {
  form.msg = create ? 'Making your account…' : 'Signing in…'; updateStart();
  try {
    save(); await signIn(form.name, form.pin, create);
    form.pin = ''; form.show = false; form.msg = '';
    toast(`Hi ${account.user.name}! 🏟️`); wantAvatars([account.user.id]); switchedUser();
  } catch (e) { form.msg = e.message || String(e); updateStart(); }
}

function resetGame() {
  sheet(`<div style="font-size:64px">⚠️</div><h2>Start over?</h2><p>This wipes your franchise, your athletes and all your levels${account.user ? ', on every device' : ''}. It can't be undone.</p>
    <button class="btn grey" data-close>No, keep my franchise</button><button class="btn" style="background:#e03131" id="reallyReset">Yes, start over</button>`);
  $('reallyReset').onclick = async () => {
    const lifetimeWas = S.lifetime;
    S = FF.newGame(); S.act = Date.now(); save();
    // the server keeps the save that's further along, so a fresh start has to overwrite it on purpose
    if (account.user && sb && cloud.state === 'ok' && lifetimeWas > 0) { try { const { data } = await sb.rpc('franchise_frenzy_load'); if (data) setRev(data.rev); } catch (e) { /* */ } cloudPush(true); }
    closeSheet(); toast('🔄 New franchise started!'); updateStart();
  };
}

/* ───────── start screen ───────── */
function accountHTML() {
  if (!account.enabled) return '<p class="soft2">Accounts aren\'t available right now. Your franchise saves on this device.</p>';
  if (account.user) {
    const note = cloud.state === 'ok' ? '☁️ Saved to your account' : cloud.state === 'missing' ? '💾 Saved on this device (a grown-up needs to run franchise-frenzy/supabase/franchise_frenzy.sql in Supabase)' : cloud.state === 'offline' ? '📴 Offline: saved on this device for now' : '⏳ Checking your account…';
    return `<div class="acct"><button class="avbtn" id="avatarBtn" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
      <div><b>${esc(account.user.name)}</b><small>${esc(note)}</small></div><button class="btn small grey" id="signOutBtn">Sign out</button></div>`;
  }
  if (!form.show) return '<div class="acct"><button class="btn small" id="showSignIn">🔑 Sign in</button><small>Save to your account and get on the leaderboard. Same name and PIN in every James Games game.</small></div>';
  return `<div class="signin"><b>🔑 Sign in with your James Games account</b>
    <div class="namerow"><input id="acName" maxlength="20" placeholder="Name" autocomplete="username" value="${esc(form.name)}"><input id="acPin" type="password" inputmode="numeric" placeholder="PIN" autocomplete="current-password" value="${esc(form.pin)}"></div>
    ${form.msg ? `<p class="soft2">${esc(form.msg)}</p>` : ''}
    <div><button class="btn small grey" id="hideSignIn">Cancel</button><button class="btn small" id="signInBtn">Sign in</button><button class="btn small green" id="newAccountBtn">New account</button></div></div>`;
}
// ❓ How to play and 🎓 Learn to play move into the corner ❓ from level 5 on (pinochle/js/corner.js reads data-played).
// The level can change after corner.js has looked (a save from the account, a season won): a fresh 🏠 link makes it look again.
let knewIt = null;
function cornerHelp() {
  const how = $('howBtn'), knows = S.level + 1 >= 5;
  how.dataset.played = S.level + 1;
  if (playing || knows === knewIt) return;
  knewIt = knows;
  for (const b of [how, $('learnBtn')]) b.classList.remove('jgc-hide');
  const a = document.querySelector('#start .btns a[href="../"]'), fresh = a.cloneNode(true);
  fresh.classList.remove('jgc-hide'); delete fresh.dataset.jgc; a.replaceWith(fresh);
}
function updateStart() {
  cornerHelp();
  const li = FF.levelInfo(S.level);
  $('startSub').innerHTML = S.level === 0 && !S.lifetime ? 'Build a sports franchise from the backyard to the Dynasty League!'
    : `<b>${esc(teamName())}</b> · Level ${S.level + 1} · ${li.sport.emoji} ${esc(li.league.name)} · 🏆 ${S.trophies}`;
  $('playBtn').textContent = S.lifetime ? '▶️ Keep playing' : '▶️ Play';
  const focused = document.activeElement && document.activeElement.id;
  $('account').innerHTML = accountHTML();
  if (focused && $(focused)) $(focused).focus();
  if (playing) renderTop();
}
function showStart() { playing = false; closeSheet(); $('start').classList.remove('hidden'); $('app').classList.add('hidden'); updateStart(); }
function startPlaying() {
  $('start').classList.add('hidden'); $('app').classList.remove('hidden');
  if (!counted) { counted = true; window.jgUsage && window.jgUsage.start(); }
  playing = true; buildField();
  if (!S.lifetime && !S.franchise.named) setTimeout(() => renameSheet(true), 200);
  else if (!S.lifetime) setTimeout(howSheet, 200);
}

/* ───────── time passing, away earnings, events ───────── */
function catchUp(now, show = true) {
  const gap = now - S.last;
  if (gap <= 0) { S.last = now; return null; }
  if (gap < 10e3) { const r = FF.advance(S, gap, now); S.last = now; return r; }
  // Been away: coaches earn up to the cap.
  const cap = FF.awayCap(S), r = FF.advance(S, Math.min(gap, cap), Math.min(now, S.last + cap));
  S.last = now;
  if (show && gap > 60e3 && (r.coins > 0 || r.event.coins > 0)) {
    sheet(`<div style="font-size:72px">🧢</div><h2>Welcome back!</h2><p>You were away for <b>${fmtTime(gap)}</b>.</p>
      ${r.coins > 0 ? `<p>Your season coaches earned <b>🪙 ${fmt(r.coins)}</b>!</p>` : ''}
      ${r.event.coins > 0 ? `<p>Your event coaches earned <b>🪙 ${fmt(r.event.coins)}</b>!</p>` : ''}
      ${gap > cap ? `<p class="soft">(Coaches work up to ${cap / 3600e3} hours while you're away. 🌙 Night Shift in the 🛒 Shop makes it longer.)</p>` : ''}
      <button class="btn gold" data-close>💰 Collect</button>`, 'welcome');
  }
  save();
  return r;
}
// Start new events, pay prizes for tiers reached.
function checkEvents() {
  if (S.level < EVENTS_FROM) return;
  const hadSlot = S.event && S.event.slot;
  const owed = FF.ensureEvent(S);
  if (owed && owed.length) toast(`🎉 The last event ended: you got ${owed.length} more prize${owed.length > 1 ? 's' : ''}!`);
  if (hadSlot != null && S.event.slot !== hadSlot) { if (view === 'event') { view = 'main'; } if (playing) buildField(); save(); return; }
  const got = FF.grantEventTiers(S);
  if (got.length) {
    const last = got[got.length - 1].reward, star = FF.CARD[FF.eventStar(S.event.slot)];
    const fame = got.reduce((a, g) => a + (g.reward.fame || 0), 0);
    toast(`🎉 Event prize! +💎${got.reduce((a, g) => a + g.reward.gems, 0)}` + (fame ? ` +🌟${fame}` : '') + (got.some((g) => g.reward.box) ? ' 🎁' : '') + (got.some((g) => g.reward.star) ? ` and ⭐ ${star.name}!` : ''));
    save(); if (playing) { renderSide(true); renderTabs(); renderTop(); }
    void last;
  }
}


/* ───────── 🎓 learn to play ─────────
   A practice franchise that only lives in memory (your real one is put aside and comes back after, with what its
   coaches earned meanwhile). The coach (pinochle/js/coach.js) shows tapping, upgrading, hiring a coach and season
   tasks; only the move it shows can be made. Nothing is saved, sent to the cloud or counted. */
let practice = null;   // { saved: your real S, step, gift }
const coach = new window.JGCoach({ name: '🏟️ Franchise Frenzy', avoid: '#grid', onExit: () => endPractice() });
function startPractice() {
  if (practice) return;
  save();
  practice = { saved: S, step: 0 };
  S = FF.newGame(); S.franchise = { city: 'Practice', mascot: 'Pups', named: true }; S.buy = 1;
  view = 'main';
  $('start').classList.add('hidden'); $('app').classList.remove('hidden');
  playing = true; buildField(); practiceCoach();
}
function endPractice(then) {
  if (!practice) return;
  S = practice.saved; practice = null;
  coach.close(); closeSheet();
  catchUp(Date.now(), false);
  view = 'main';
  if (then === 'again') { startPractice(); return; }
  if (then === 'play') { startPlaying(); return; }
  showStart();
}
const P_INTRO = [
  { title: '🏟️ Welcome to Franchise Frenzy!', body: '<p>You run a sports team! Your <b>money makers</b> earn 🪙 coins, and coins make them bigger and faster.</p><p>This is a practice team, so your real one is safe.</p>' },
];
function practiceAllows(d, id) {
  if (['menuBtn', 'howBtn'].includes(id) || d.close != null) return true;
  const want = practiceWant();
  const ok = want === 'tap' ? d.tap === '0' : want === 'buy' ? d.buy === '0' : want === 'hire' ? d.hire === '0' : want === 'claim' ? d.claim === '0' : false;
  if (!ok) toast('In practice, tap what the 👆 shows.');
  return ok;
}
// What the player should do now.
function practiceWant() {
  const B = S.main, st = B.stations[0];
  if (practice.step < P_INTRO.length) return 'intro';
  if (!st.coach) {
    if (st.lv < 2) return B.coins >= FF.bCost(B, 0, st.lv, 1) ? 'buy' : st.run ? 'wait' : 'tap';
    if (!practice.gift) return 'gift';
    return 'hire';
  }
  if (!B.claimed[0]) return FF.taskDone(B, FF.tasksFor(0)[0]) ? 'claim' : 'earn';
  return 'done';
}
function practiceTip() {
  const i = practice.step;
  if (i < P_INTRO.length) return { ...P_INTRO[i], next: () => { practice.step++; practiceCoach(); } };
  const B = S.main, want = practiceWant(), tile = '#grid .st:first-child';
  switch (want) {
    case 'tap': return { title: '👆 Tap to sell!', point: '#grid [data-tap="0"]', body: `<p>Tap the 🎟️ <b>Ticket Booth</b>. When the bar fills, you get coins. Then tap again!</p><p>🪙 ${fmt(B.coins)} of ${fmt(FF.bCost(B, 0, B.stations[0].lv, 1))} for an upgrade.</p>` };
    case 'wait': return { title: '⏳ Selling…', point: '#grid [data-tap="0"]', body: `<p>Wait for the bar to fill, then tap again.</p><p>🪙 ${fmt(B.coins)} of ${fmt(FF.bCost(B, 0, B.stations[0].lv, 1))} for an upgrade.</p>` };
    case 'buy': return { title: '⬆️ Upgrade!', point: '#grid [data-buy="0"]', body: '<p>You have enough coins! Tap <b>⬆️ +1</b> to level up. Each level earns more per sale, and every ⭐ milestone doubles it.</p>' };
    case 'gift': return { title: '🧢 Coaches', point: tile, body: '<p>Tapping all day is tiring! A 🧢 <b>coach</b> sells by itself, even when the game is closed.</p><p>Coaches cost 🪙 50. Here’s a practice gift!</p>',
      buttons: [['🎁 Get 🪙 50', () => { practice.gift = true; S.main.coins += 50; renderTiles(); renderTop(); practiceCoach(); }]] };
    case 'hire': return { title: '🧢 Hire a coach', point: '#grid [data-hire="0"]', body: '<p>Tap <b>🧢 Coach</b> to hire one for the Ticket Booth.</p>' };
    case 'earn': return { title: '📋 Season tasks', point: '#side .tasks', where: 'top', body: '<p>Look, the booth runs by itself now! 🎉</p><p>Over here are your <b>season tasks</b>. Finish them to get 💎 gems and 🎁 boxes of star athletes. Wait for the first one…</p>' };
    case 'claim': return { title: '✅ Task done!', point: '#side [data-claim="0"]', where: 'top', body: '<p>You earned 10 coins! Tap <b>✅ Get</b> to collect your prize.</p>' };
    default: return { title: '🏆 You’ve got it!', where: 'top',
      body: '<p>Finish <b>all</b> the tasks to win the season and move up a league. Open more money makers, hire coaches, and use 📣 <b>Hype</b> for double money!</p>',
      buttons: [['▶️ Play for real', () => endPractice('play')], ['🔁 Practice again', () => endPractice('again')]] };
  }
}
function practiceCoach() { if (practice && playing) coach.show(practiceTip()); }

let lastUi = 0, lastSave = Date.now();
function frame() {
  const now = Date.now();
  const r = catchUp(now);
  if (r && r.done) trackTaps(r, now);
  if (r && playing) {
    const B = board(), done = B.event ? r.event.done : r.done;
    if (done.length) {
      const { mult: mults, speed } = FF.boardBoosts(S, B), hype = now < S.hypeUntil ? 2 : 1;
      for (const k of done) if (FF.runTime(B, k, S, speed) >= 1 || !B.stations[k].coach) pop(k, FF.bProfit(B, k, B.stations[k].lv, mults) * hype);
    }
  }
  if (now - lastUi > 250) {
    lastUi = now; checkEvents();
    if (playing) { renderTop(); renderSide(); renderTabs(); }
  }
  if (playing) renderTiles();
  if (practice && now - lastUi < 20) practiceCoach();
  if (now - lastSave > 5000) { lastSave = now; save(); }
  // Something the player did goes to the account within seconds (so the next device has it); just earning, once a minute.
  if (!document.hidden && account.user && !cloud.busy && dirty && now - cloud.lastPush > (cloud.state === 'ok' && unsent() ? 8e3 : 60e3) && ['ok', 'offline'].includes(cloud.state)) cloudPush();
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); cloudPush(true); } else lookAgain(); });
addEventListener('focus', lookAgain);
addEventListener('pageshow', (e) => { if (e.persisted) lookAgain(); });
addEventListener('pagehide', save);
addEventListener('online', () => { if (account.user && cloud.state !== 'ok') cloudLoad(); });

catchUp(Date.now(), true);
checkEvents();
updateStart();
requestAnimationFrame(frame);
if (account.user) { wantAvatars([account.user.id]); cloudLoad(); }
const keyBeforeVerify = keyFor();
verify().then(() => {
  const was = keyBeforeVerify;
  if (account.user) wantAvatars([account.user.id]);
  if (keyFor() !== was) switchedUser(); else updateStart();
}).catch(() => { /* offline */ });
// for automated tests and the browser console
window.franchiseFrenzy = { get S() { return S; }, set S(v) { S = v; }, get cloud() { return cloud; }, rebuild: () => buildField() };
