// Pocket Pet: your own pet that lives on the family server. Visit once a day to look after it.
// Sign-in and avatars use Pinochle's shared code, so one account works in every game.
// The pet itself is kept in Supabase (supabase/pocket_pet.sql); pet.js has the rules (the same sums the server does).
// Add ?demo to the address to try it without an account (saved only on this device, with buttons to skip time).
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import * as P from './pet.js';
import { petSVG, eggSVG } from './draw.js';
import { ROOMS } from './rooms.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 🎓 Learn to play: a coached visit with a pretend pet (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'pocketPet.';
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* */ } },
};

// ───────── talking to the server ─────────
const SETUP_MSG = 'The pet house isn’t built yet. A grown-up needs to run pocket-pet/supabase/pocket_pet.sql in Supabase once.';
function friendly(e) {
  const m = e?.message || String(e);
  if (/Could not find the function|schema cache|pocket_pet_\w+ does not exist|relation .*pocket_pet/i.test(m)) return SETUP_MSG;
  if (/JWT|not signed in/i.test(m)) return 'Your sign-in ran out. Sign out and back in, then try again.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Can’t reach the pet house. Check your internet. 📶';
  return m;
}
const realApi = {
  async call(fn, args) {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(friendly(error));
    return data;
  },
  get() { return this.call('pocket_pet_get', { p_tz: TZ }); },
  create(name, look) { return this.call('pocket_pet_create', { p_name: name, p_look: look, p_tz: TZ }); },
  act(a, arg) { return this.call('pocket_pet_act', { p_action: a, p_arg: String(arg ?? ''), p_tz: TZ }); },
  family() { return this.call('pocket_pet_family', { p_tz: TZ }); },
  heart(to) { return this.call('pocket_pet_send_heart', { p_to: to, p_tz: TZ }); },
};
// ?demo: the same rules, saved on this device only, with a pretend clock that can skip ahead.
const demoApi = {
  load() { return store.get('demo', { pet: null, shift: 0, sent: {} }); },
  save(d) { store.set('demo', d); },
  now(d) { return Date.now() + d.shift; },
  reply(d, result) { return { pet: d.pet, now: new Date(this.now(d)).toISOString(), result: result || {}, hearts: d.pet?.hatched_at ? [{ from: null, name: 'Grandma', at: d.pet.hatched_at }] : [] }; },
  async get() { const d = this.load(); if (d.pet) { d.pet = P.settle(d.pet, this.now(d)); this.save(d); } return this.reply(d); },
  async create(name, look) { const d = this.load(); d.pet = P.createPet('demo', name, look, this.now(d), TZ); this.save(d); return this.reply(d); },
  async act(a, arg) {
    const d = this.load();
    try { const r = P.act(d.pet, a, arg, this.now(d), TZ); d.pet = r.pet; this.save(d); return this.reply(d, r.result); } catch (e) { throw new Error(e.message); }
  },
  async family() {
    const d = this.load(), t = this.now(d), day = P.localDay(t, TZ);
    const fake = (owner, owner_name, name, look, care_days, hat, room) => ({ ...P.settle({ ...P.createPet(owner, name, look, t - 30 * 3600000, TZ), hatched_at: new Date(t - 9e8).toISOString(), care_days, streak: Math.min(care_days, 5), hat, room, food: 80, fun: 70, clean: 90, energy: 60 }, t), owner, owner_name, sent_today: !!d.sent[owner + day] });
    const list = [fake('g', 'Grandma', 'Biscuit', { shape: 'bear', color: 1, pattern: 'belly', eyes: 'lashes' }, 20, 'crown', 'garden'),
      fake('d', 'Dad', 'Zap', { shape: 'dino', color: 4, pattern: 'spots', eyes: 'round' }, 5, 'cap', 'space')];
    if (d.pet) list.unshift({ ...P.settle(d.pet, t), owner: 'demo', owner_name: 'You', sent_today: false });
    return list;
  },
  async heart(to) { const d = this.load(); const k = to + P.localDay(this.now(d), TZ); const already = !!d.sent[k]; d.sent[k] = 1; this.save(d); return { ok: true, already }; },
};
let api = DEMO ? demoApi : realApi;   // 🎓 the lesson swaps in lessonApi for a while

// ───────── state ─────────
const S = {
  screen: 'loading',   // loading | signin | setup | create | egg | room | visit
  pet: null, offset: 0, hearts: [], family: [], visit: null,
  busy: false, msg: '', joyUntil: 0, eggTaps: 0, error: '',
  form: { name: '', pin: '' },
  design: { shape: 'blob', color: 0, pattern: 'plain', eyes: 'round', name: '' },
  shopTab: 'hat', sound: store.get('sound', true),
};
const now = () => Date.now() + S.offset;
const live = () => (S.pet ? P.settle(S.pet, now()) : null);
const today = () => P.localDay(now(), TZ);
const meId = () => (DEMO ? 'demo' : account.user?.id);

function apply(reply) {
  if (!reply) return;
  const before = S.pet ? P.stageOf(live()).id : null;
  S.pet = reply.pet || null;
  if (reply.now) S.offset = Date.parse(reply.now) - Date.now();
  S.hearts = reply.hearts || [];
  if (!S.pet) S.screen = 'create';
  else if (!S.pet.hatched_at) S.screen = S.screen === 'visit' ? 'visit' : 'egg';
  else if (S.screen !== 'visit') S.screen = 'room';
  const after = S.pet ? P.stageOf(live()).id : null;
  if (before && after && before !== after && before !== 'egg') setTimeout(() => showGrew(after), 900);
  checkHearts();
}

async function load() {
  S.screen = 'loading'; render();
  try {
    if (!DEMO) {
      if (!account.enabled) { S.error = 'The accounts didn’t load. Check your internet and try again.'; S.screen = 'setup'; render(); return; }
      await verify();
      if (!account.user) { S.screen = 'signin'; render(); return; }
    }
    apply(await api.get());
  } catch (e) {
    S.error = e.message; S.screen = e.message === SETUP_MSG ? 'setup' : 'setup';
  }
  render();
}

// Do one thing to the pet on the server, then redraw.
async function act(a, arg, { quiet = false } = {}) {
  if (S.busy && !quiet) return null;
  if (!quiet) S.busy = true;
  try {
    const r = await api.act(a, arg);
    apply(r); render();
    return r.result || {};
  } catch (e) {
    const m = friendly(e);
    toast(m);
    if (m === SETUP_MSG) { S.error = m; S.screen = 'setup'; render(); }
    return null;
  } finally { if (!quiet) S.busy = false; }
}

// ───────── sounds ─────────
let ac = null;
function beep(notes, type = 'sine', len = 0.12, vol = 0.12) {
  if (!S.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const f of notes) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); t += len * 0.8;
    }
  } catch { /* no sound */ }
}
const sfx = {
  pop: () => beep([880, 1320], 'sine', 0.07),
  chomp: () => beep([220, 180, 220, 180], 'square', 0.08, 0.05),
  yay: () => beep([523, 659, 784, 1047], 'triangle', 0.13),
  love: () => beep([660, 880], 'sine', 0.12, 0.08),
  splash: () => beep([400, 600, 500, 700], 'sine', 0.09, 0.07),
  nope: () => beep([300, 220], 'sawtooth', 0.12, 0.05),
  snore: () => beep([180, 150], 'sine', 0.3, 0.06),
};

// ───────── little effects ─────────
function toast(m) {
  const t = $('toast'); t.textContent = m; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
function floatAt(emoji, x, y, n = 1) {
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'float'; el.textContent = emoji;
    el.style.left = `${x + (Math.random() - 0.5) * 80}px`; el.style.top = `${y + (Math.random() - 0.5) * 40}px`;
    el.style.animationDelay = `${i * 0.12}s`;
    $('fx').append(el); setTimeout(() => el.remove(), 1700 + i * 120);
  }
}
function petCenter() {
  const r = $('petBox').getBoundingClientRect(), s = $('scene').getBoundingClientRect();
  return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height * 0.45 };
}
function confetti(n = 60) {
  const colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#b197fc', '#ff8fab'];
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'confetti';
    el.style.left = `${Math.random() * 100}%`; el.style.background = colors[i % colors.length];
    el.style.animationDelay = `${Math.random() * 0.6}s`; el.style.animationDuration = `${1.6 + Math.random()}s`;
    $('fx').append(el); setTimeout(() => el.remove(), 3500);
  }
}
function flyToPet(emoji, from) {
  const s = $('scene').getBoundingClientRect(), c = petCenter();
  const el = document.createElement('div');
  el.className = 'fly'; el.textContent = emoji;
  el.style.left = `${from ? from.x - s.left : s.width / 2}px`; el.style.top = `${from ? from.y - s.top : s.height}px`;
  $('fx').append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.left = `${c.x - 32}px`; el.style.top = `${c.y}px`; el.style.transform = 'scale(.4)'; el.style.opacity = '.2'; }));
  setTimeout(() => el.remove(), 800);
}
function joy(ms = 1400) { S.joyUntil = Date.now() + ms; renderPet(); setTimeout(renderPet, ms + 30); }
let mouthOpen = false;
function chomp() {
  let n = 0; const iv = setInterval(() => { mouthOpen = !mouthOpen; renderPet(); if (++n >= 6) { clearInterval(iv); mouthOpen = false; renderPet(); } }, 180);
}

// ───────── drawing the screen ─────────
const set = (id, html) => { const el = $(id); if (el._html !== html) { el._html = html; el.innerHTML = html; } };
const isNight = () => { const h = new Date(now()).getHours(); return h >= 20 || h < 7; };
function roomHTML(room, sleeping) {
  const r = ROOMS[room] || ROOMS.home;
  const night = isNight();
  let h = `<div class="room ${night ? 'night' : ''} ${sleeping ? 'sleeping' : ''}"><div class="wall" style="background:${r.wall}"></div><div class="floor" style="background:${r.floor}"></div>`;
  if (r.window) h += `<div class="win">${night ? '🌙' : '☀️'}</div>`;
  if (r.rug) h += `<div class="rug" style="background:${r.rug}"></div>`;
  if (r.sun) h += `<div class="deco" style="left:88%;top:12%;font-size:10vmin">${night ? '🌙' : '☀️'}</div>`;
  h += r.deco.map(([e, x, y, sz]) => `<div class="deco" style="left:${x}%;top:${y}%;font-size:${sz}vmin">${e}</div>`).join('');
  const fx = { snow: '❄', leaves: '🍂', bubbles: '🫧' }[r.fx];
  if (fx) for (let i = 0; i < 12; i++) h += `<div class="flake ${r.fx === 'bubbles' ? 'up' : ''}" style="left:${(i * 37) % 100}%;animation-duration:${6 + (i % 5)}s;animation-delay:-${i * 0.9}s">${fx}</div>`;
  if (r.fx === 'stars') for (let i = 0; i < 10; i++) h += `<div class="twinkle" style="left:${(i * 41 + 7) % 100}%;top:${(i * 23) % 60}%;animation-delay:-${i * 0.4}s">✦</div>`;
  if (r.fx === 'disco') h += '<div class="disco"></div>';
  return h + '<div class="dim"></div></div>';
}

function speechFor(p) {
  if (!p.hatched_at) return S.eggTaps ? ['Keep tapping! 🥚', 'Almost…!', 'It’s wiggling!', 'One more!'][Math.min(S.eggTaps - 1, 3)] : 'Tap the egg to hatch it! 🥚';
  if (p.paused_at) return '⏸️ Paused! I’m having a long, cozy rest. See you soon! 💤';
  if (p.sick) return 'I have a tummy ache… 🤒 Can I have medicine? 💊';
  if (p.sleeping) return p.energy >= 100 ? 'Zzz… (tap ☀️ to wake me up)' : 'Zzz…';
  const low = P.NEEDS.map((n) => [n, p[n]]).sort((a, b) => a[1] - b[1])[0];
  if (low[1] < 40) return { food: 'I’m hungry! 🍎', fun: 'Let’s play! 🎾', clean: 'I need a bath! 🛁', energy: 'I’m sooo sleepy… 💤' }[low[0]];
  if (p.gift_day !== today()) return 'There’s a present for you! 🎁';
  if (Math.min(p.food, p.fun, p.clean) >= 90) return 'I’m all set! See you tomorrow! 💖';
  if (low[1] < 70) return { food: 'A snack would be nice… 🍪', fun: 'Wanna play? 🫧', clean: 'I’m a bit messy! 🧽', energy: 'Yawn… 🥱' }[low[0]];
  return `I love you, ${esc(account.user?.name || 'friend')}! 💖`;
}

function renderPet() {
  const box = $('petBox');
  const p = S.screen === 'visit' ? S.visit : live();
  if (!p || !['egg', 'room', 'visit'].includes(S.screen)) { set('petBox', ''); box.className = ''; return; }
  const st = P.stageOf(p);
  let mood = P.mood(p);
  if (Date.now() < S.joyUntil && mood !== 'sick' && mood !== 'egg') mood = 'joy';
  box.className = mood === 'joy' ? 'joy' : mood;
  set('petBox', st.id === 'egg' ? eggSVG(p.look, Math.min(S.eggTaps, 4)) : petSVG({ look: p.look, stage: st.id, mood, hat: p.hat, extra: p.extra, open: mouthOpen }));
}

function metersHTML(p) {
  const col = (v) => (v > 60 ? 'var(--good)' : v > 30 ? 'var(--ok)' : 'var(--bad)');
  const icons = { food: '🍎', fun: '🎾', clean: '🛁', energy: '💤' };
  let h = P.NEEDS.map((n) => `<div class="meter" title="${n}"><b>${icons[n]}</b><div class="mbar"><i style="width:${Math.max(3, p[n])}%;background:${col(p[n])}"></i></div></div>`).join('');
  if (S.screen === 'room') {
    if (p.paused_at) h += '<div class="allset">⏸️ Paused. Nothing changes until you come back.</div>';
    else if (p.sick) h += '<div class="allset warn">🤒 Tummy ache! Give medicine 💊</div>';
    else if (Math.min(p.food, p.fun, p.clean) >= 90) h += '<div class="allset">✅ All set until tomorrow! Going away? Tap ⏸️ Pause.</div>';
    else if (P.hoursLeft(p) < 10) h += '<div class="allset warn">⏰ Your pet needs you soon!</div>';
  }
  return h;
}

function actionsHTML(p) {
  if (S.screen === 'visit') {
    const v = S.visit;
    return `<button class="act" data-a="home">⬅️<span>Home</span></button>
      ${v.owner === meId() ? '' : `<button class="act love" data-a="heart" ${v.sent_today ? 'disabled' : ''}>❤️<span>${v.sent_today ? 'Sent today!' : 'Send love'}</span></button>`}`;
  }
  if (S.screen !== 'room') return '';
  if (p.paused_at) return '<button class="act big" data-a="unpause">▶️<span>I’m back!</span></button><button class="act" data-a="shop">🛍️<span>Shop</span></button>';
  const off = p.sick ? 'off' : '';
  const sleepBtn = p.sleeping ? '<button class="act" data-a="wake">☀️<span>Wake up</span></button>' : `<button class="act ${off}" data-a="sleep">💤<span>Sleep</span></button>`;
  return (p.sick ? '<button class="act big" data-a="medicine">💊<span>Medicine</span></button>' : '')
    + `<button class="act ${off}" data-a="feedMenu">🍎<span>Feed</span></button>
    <button class="act ${off}" data-a="playMenu">🎾<span>Play</span></button>
    <button class="act ${off}" data-a="clean">🛁<span>Bath</span></button>
    ${sleepBtn}
    <button class="act" data-a="shop">🛍️<span>Shop</span></button>
    ${p.sick ? '' : '<button class="act" data-a="pauseAsk">⏸️<span>Pause</span></button>'}`;
}

const POOP_SPOTS = [[24, 80], [70, 86], [36, 90]];
function extrasHTML(p) {
  if (S.screen !== 'room' || !p.hatched_at) return '';
  let h = '';
  const n = (p.clean < 70) + (p.clean < 45) + (p.clean < 20);
  for (let i = 0; i < n; i++) h += `<button class="poop" data-a="clean" style="left:${POOP_SPOTS[i][0]}%;top:${POOP_SPOTS[i][1]}%" aria-label="Clean up">💩</button>`;
  if (p.gift_day !== today() && !p.paused_at) h += '<button class="giftbox" data-a="gift" style="right:5%;top:30%" aria-label="Open present">🎁</button>';
  if (p.paused_at) h += '<div class="pausebadge">⏸️</div>';
  if (p.sleeping || p.paused_at) h += '<div class="zzz" style="left:56%;top:26%">Z</div><div class="zzz" style="left:60%;top:24%;animation-delay:1s">z</div><div class="zzz" style="left:58%;top:28%;animation-delay:2s">Z</div>';
  return h;
}

function titleHTML() {
  if (S.screen === 'visit') return `🏡 ${esc(S.visit.owner_name)}’s ${esc(S.visit.name)}`;
  const p = live();
  if (!p || !['room', 'egg'].includes(S.screen)) return '🐣 Pocket Pet';
  return `${esc(p.name)}<small>${P.stageOf(p).id === 'egg' ? 'Egg' : `${P.stageOf(p).name} · Day ${p.care_days}`}</small>`;
}

function render() {
  const p = live();
  set('title', titleHTML());
  const inGame = ['room', 'egg', 'visit'].includes(S.screen);
  $('streak').textContent = inGame && p?.hatched_at && S.screen !== 'visit' ? `🔥 ${p.streak}` : '';
  $('coins').textContent = inGame && p && S.screen !== 'visit' ? `🪙 ${p.coins}` : '';
  $('famBtn').hidden = !(inGame && (DEMO || account.user)) || !!lesson;
  const shown = S.screen === 'visit' ? S.visit : p;
  set('room', inGame && shown ? roomHTML(shown.room, shown.sleeping || !!shown.paused_at) : '');
  set('extras', inGame && p ? extrasHTML(p) : '');
  renderPet();
  $('speech').textContent = S.screen === 'visit' ? visitSpeech() : inGame && p ? speechFor(p) : '';
  set('meters', inGame && shown && shown.hatched_at ? metersHTML(shown) : '');
  set('actions', inGame && shown ? actionsHTML(shown) : '');
  set('page', pageHTML());
  if (lesson) coach.show(lessonTip());
}
const visitSpeech = () => (S.visit.paused_at ? '⏸️ I’m paused while my owner is away. 💤' : S.visit.sick ? 'I don’t feel so good… 🤒' : S.visit.sleeping ? 'Zzz…' : S.visit.sent_today ? 'Thank you for the love! 💖' : `Hi! I’m ${S.visit.name}! 👋`);

// Full pages: loading, sign-in, setup problems, and making a new pet.
function pageHTML() {
  switch (S.screen) {
    case 'loading': return '<div class="page"><div class="sheet"><h2>🐣 Pocket Pet</h2><p class="soft">Waking up your pet…</p></div></div>';
    case 'setup': return `<div class="page"><div class="sheet"><h2>🐣 Pocket Pet</h2><p>${esc(S.error)}</p>
      <div class="row"><a class="btn gray" href="../" style="display:grid;place-items:center;text-decoration:none">🏠 All games</a><button class="btn" data-a="retry">🔄 Try again</button></div></div></div>`;
    case 'signin': return signinHTML();
    case 'create': return createHTML();
    default: return '';
  }
}

function signinHTML() {
  const hero = [['bunny', 0, 'belly'], ['kitty', 6, 'spots'], ['dino', 3, 'plain']].map(([shape, color, pattern], i) => petSVG({ look: { shape, color, pattern, eyes: 'sparkle' }, stage: ['baby', 'kid', 'baby'][i], mood: 'happy' })).join('');
  return `<div class="page"><div class="sheet">
    <h2>🐣 Pocket Pet</h2>
    <div class="hero">${hero}</div>
    <p><b>Your very own pet!</b> Hatch it, feed it, play with it and watch it grow. Visit once a day.</p>
    <button class="btn learn" data-a="learn" style="width:100%;margin-bottom:8px">🎓 Learn to play</button>
    <h3>🔑 Sign in with your James Games account</h3>
    <p class="soft" style="font-size:16px">Your James Games account: the same name and PIN in every game. Your pet lives on your account, so it’s there on any iPad.</p>
    <div class="field"><input id="fName" value="${esc(S.form.name)}" maxlength="20" placeholder="Name" autocomplete="username"></div>
    <div class="field"><input id="fPin" type="password" inputmode="numeric" value="${esc(S.form.pin)}" placeholder="PIN" autocomplete="current-password"></div>
    ${S.msg ? `<p class="msg">${esc(S.msg)}</p>` : ''}
    <div class="row"><button class="btn go" data-a="signIn" data-v="0">Sign in</button><button class="btn gray" data-a="signIn" data-v="1">✨ New account</button></div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none">🏠 All games</a></div>
  </div></div>`;
}

function designerHTML(d) {
  const look = { shape: d.shape, color: d.color, pattern: d.pattern, eyes: d.eyes };
  const mini = (over) => petSVG({ look: { ...look, ...over }, stage: 'grown', mood: 'happy' });
  return `<div class="preview">${petSVG({ look, stage: 'grown', mood: 'happy' })}</div>
    <h3>Shape</h3><div class="pick">${P.SHAPES.map((s) => `<button class="${s === d.shape ? 'on' : ''}" data-a="design" data-k="shape" data-v="${s}">${mini({ shape: s })}</button>`).join('')}</div>
    <h3>Color</h3><div class="pick">${P.COLORS.map((c, i) => `<button class="sw ${i === d.color ? 'on' : ''}" style="background:${c}" data-a="design" data-k="color" data-v="${i}" aria-label="color ${i + 1}"></button>`).join('')}</div>
    <h3>Pattern</h3><div class="pick">${P.PATTERNS.map((s) => `<button class="${s === d.pattern ? 'on' : ''}" data-a="design" data-k="pattern" data-v="${s}">${mini({ pattern: s })}</button>`).join('')}</div>
    <h3>Eyes</h3><div class="pick">${P.EYES.map((s) => `<button class="${s === d.eyes ? 'on' : ''}" data-a="design" data-k="eyes" data-v="${s}">${mini({ eyes: s })}</button>`).join('')}</div>
    <h3>Name</h3><div class="field"><input id="dName" value="${esc(d.name)}" maxlength="16" placeholder="Your pet’s name"></div>`;
}
function createHTML() {
  return `<div class="page"><div class="sheet">
    <h2>✨ Make your pet!</h2>
    <p class="soft">Pick how it looks. You can change it later.</p>
    ${designerHTML(S.design)}
    ${S.msg ? `<p class="msg">${esc(S.msg)}</p>` : ''}
    <div class="row"><button class="btn go" data-a="makePet">🥚 Get my egg!</button></div>
  </div></div>`;
}

// ───────── sheets (pop-ups) ─────────
let sheetOpen = null;
function openSheet(kind, html) {
  sheetOpen = kind;
  $('sheet').innerHTML = html;
  $('overlay').classList.add('show');
  if (lesson) coach.show(lessonTip());
}
function closeSheet() { sheetOpen = null; $('overlay').classList.remove('show'); $('sheet').innerHTML = ''; if (lesson) coach.show(lessonTip()); }

function feedSheet() {
  const p = live();
  const treats = P.CATALOG.filter((c) => c.kind === 'treat');
  openSheet('feed', `<h2>🍎 Feed ${esc(p.name)}</h2>
    <div class="grid">
      <button class="card on" data-a="feed" data-v="meal"><span class="e">🍲</span>Dinner<span class="price">Free</span></button>
      ${treats.map((t) => `<button class="card" data-a="feed" data-v="${t.id}" ${p.coins < t.price ? 'disabled' : ''}><span class="e">${t.emoji}</span>${esc(t.name)}<span class="price">🪙 ${t.price}</span></button>`).join('')}
    </div>
    <p class="soft" style="font-size:16px">Dinner fills the tummy. Treats cost coins and are extra fun! 😋</p>
    <div class="row"><button class="btn gray" data-a="close">Close</button></div>`);
}
function playSheet() {
  const p = live();
  const left = p.play_day === today() ? Math.max(0, P.PLAY_COINS_PER_DAY - p.play_coins) : P.PLAY_COINS_PER_DAY;
  openSheet('play', `<h2>🎾 Play with ${esc(p.name)}</h2>
    <div class="grid" style="grid-template-columns:1fr 1fr">
      <button class="card" data-a="game" data-v="bubbles"><span class="e">🫧</span>Bubble Pop<small class="soft">Pop the bubbles!</small></button>
      <button class="card" data-a="game" data-v="which"><span class="e">👀</span>Which Way?<small class="soft">Guess where it looks</small></button>
      <button class="card" data-a="petMe"><span class="e">🤗</span>Cuddle<small class="soft">Tap your pet!</small></button>
    </div>
    <p class="soft" style="font-size:16px">${left ? `You can win up to <b>${left} 🪙</b> more today.` : 'No more coins today, but playing still makes your pet happy! 💖'}</p>
    <div class="row"><button class="btn gray" data-a="close">Close</button></div>`);
}
const SHOP_TABS = [['hat', '🎩 Hats'], ['extra', '👓 Extras'], ['room', '🏠 Rooms']];
function shopSheet() {
  const p = live();
  const tab = S.shopTab;
  const items = P.CATALOG.filter((c) => c.kind === tab);
  const none = { hat: { id: '', emoji: '🙂', name: 'No hat' }, extra: { id: '', emoji: '🙂', name: 'No extra' }, room: { id: 'home', emoji: '🏠', name: 'My room' } }[tab];
  const cur = tab === 'hat' ? p.hat || '' : tab === 'extra' ? p.extra || '' : p.room || 'home';
  const cards = [{ ...none, price: 0 }, ...items].map((c) => {
    const owned = c.price === 0 || p.items.includes(c.id);
    const using = cur === c.id;
    const label = using ? (tab === 'room' ? 'Here now' : 'Wearing') : owned ? (tab === 'room' ? 'Go' : c.id ? 'Wear' : 'Take off') : `🪙 ${c.price}`;
    return `<button class="card ${using ? 'on' : owned ? 'owned' : ''}" data-a="shopItem" data-v="${c.id}">
      <span class="e">${c.emoji}</span>${esc(c.name)}<span class="price">${label}</span></button>`;
  }).join('');
  const owned = P.CATALOG.filter((c) => c.kind === tab && p.items.includes(c.id)).length;
  openSheet('shop', `<h2>🛍️ Shop</h2>
    <div class="tabs">${SHOP_TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-a="shopTab" data-v="${k}">${l}</button>`).join('')}</div>
    <p>You have <b>🪙 ${p.coins}</b> · <span class="soft">${owned} of ${items.length} collected</span></p>
    ${tab === 'extra' ? '<p class="soft" style="font-size:16px">Extras go with a hat: glasses, scarves, necklaces and more!</p>' : ''}
    <div class="grid">${cards}</div>
    <p class="soft" style="font-size:16px">Earn coins from games and the daily 🎁 present.</p>
    <div class="row"><button class="btn gray" data-a="close">Close</button></div>`);
}
function confirmBuy(id) {
  const c = P.item(id), p = live();
  if (p.coins < c.price) { toast(`You need ${c.price} 🪙. You have ${p.coins}.`); sfx.nope(); return; }
  openSheet('buy', `<h2>${c.emoji}</h2><p style="font-size:24px">Buy the <b>${esc(c.name)}</b> for <b>🪙 ${c.price}</b>?</p>
    <div class="row"><button class="btn gray" data-a="shop">No</button><button class="btn go" data-a="buy" data-v="${id}">Yes! 🛍️</button></div>`);
}
function menuSheet() {
  const p = live();
  const hasPet = !!p;
  openSheet('menu', `${gameNameTag('🐣 Pocket Pet')}<h2>☰ Menu</h2>
    <div class="menu">
      <a class="btn gray" href="../">🏠 All games</a>
      ${hasPet && p.hatched_at ? '<button class="btn gray" data-a="book">📖 Pet book</button>' : ''}
      ${hasPet ? '<button class="btn gray" data-a="restyle">🎨 Change look</button>' : ''}
      ${(DEMO || account.user) ? '<button class="btn gray" data-a="family">👥 Friends’ pets</button>' : ''}
      ${!DEMO && account.user ? '<button class="btn gray" data-a="avatar">🧑 My avatar</button>' : ''}
      <button class="btn gray" data-a="help">❓ How it works</button>
      <button class="btn learn" data-a="learn">🎓 Learn to play</button>
      <button class="btn gray" data-a="sound">${S.sound ? '🔊 Sound on' : '🔇 Sound off'}</button>
      ${!DEMO && account.user ? '<button class="btn gray" data-a="signOut">🔑 Sign out</button>' : ''}
      ${DEMO ? '<button class="btn gray" data-a="skip" data-v="12">⏩ Skip 12 hours</button><button class="btn gray" data-a="skip" data-v="24">⏩ Skip 1 day</button><button class="btn gray" data-a="demoReset">🗑️ Start demo again</button>' : ''}
    </div>
    ${!DEMO && account.user ? `<p class="soft" style="font-size:16px">Signed in as <b>${esc(account.user.name)}</b></p>` : ''}
    ${DEMO ? '<p class="soft" style="font-size:16px">Demo: this pet is only saved on this device.</p>' : ''}
    <div class="row"><button class="btn" data-a="close">Back to my pet</button></div>`);
}
function bookSheet() {
  const p = live(), st = P.stageOf(p), nx = P.nextStage(p);
  const born = new Date(p.hatched_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  const prog = nx ? Math.round((100 * (p.care_days - st.from)) / (nx.from - st.from)) : 100;
  const owned = p.items.map((id) => P.item(id)?.emoji).filter(Boolean).join(' ');
  openSheet('book', `<h2>📖 ${esc(p.name)}’s book</h2>
    <div class="preview">${petSVG({ look: p.look, stage: st.id, mood: 'happy', hat: p.hat, extra: p.extra })}</div>
    <p><b>${st.name}</b> · hatched ${esc(born)}</p>
    ${nx ? `<div class="grow"><i style="width:${prog}%"></i></div><p class="soft">${nx.from - p.care_days} more day${nx.from - p.care_days === 1 ? '' : 's'} of looking after ${esc(p.name)} to grow into a <b>${nx.name}</b>!</p>` : '<p>🎉 All grown up!</p>'}
    <div class="stats">
      <div class="stat"><b>📅 ${p.care_days}</b><span>days looked after</span></div>
      <div class="stat"><b>🔥 ${p.streak}</b><span>streak now</span></div>
      <div class="stat"><b>🏆 ${p.best_streak}</b><span>best streak</span></div>
      <div class="stat"><b>❤️ ${p.hearts_got}</b><span>love from friends</span></div>
      <div class="stat"><b>🪙 ${p.coins}</b><span>coins</span></div>
      <div class="stat"><b>💊 ${p.sick_count}</b><span>tummy aches</span></div>
    </div>
    ${owned ? `<h3>Things ${esc(p.name)} owns</h3><p style="font-size:34px">${owned}</p>` : ''}
    <div class="row"><button class="btn" data-a="close">Close</button></div>`);
}
function helpSheet() {
  openSheet('help', `<h2>❓ How it works</h2><div class="help"><ul>
    <li>👋 <b>Visit once a day.</b> Fill up the 4 bars: 🍎 food, 🎾 fun, 🛁 clean and 💤 sleep.</li>
    <li>⏳ <b>Full bars last 30 hours</b>, so one visit a day is plenty.</li>
    <li>⏸️ <b>Going away?</b> Tap <b>Pause</b> before you go. Nothing changes until you tap ▶️ <b>I’m back!</b>, and your streak is safe.</li>
    <li>💤 <b>Tuck your pet in</b> and its bars go down slower. A tired pet falls asleep by itself.</li>
    <li>🤒 If a bar runs all the way out, your pet gets a <b>tummy ache</b>. Give it 💊 medicine and it feels better. It never runs away.</li>
    <li>🌱 <b>It grows up</b> on days you look after it: Kid after 3 days, Big kid after 7, Grown-up after 14.</li>
    <li>🔥 <b>Streak:</b> days in a row you visited. Paused days don’t count against it.</li>
    <li>🎁 <b>A present every day.</b> 🫧 Games win coins too. Spend them on 🍪 treats, 🎩 hats, 👓 extras and 🏖️ rooms. There are over 100 things to collect!</li>
    <li>👥 <b>Friends’ pets:</b> visit your friends’ pets and send ❤️ once a day. Add friends with 👥 Friends on the home page.</li>
  </ul></div><div class="row"><button class="btn" data-a="close">Got it!</button></div>`);
}
function restyleSheet() {
  const p = live();
  S.design = { ...P.cleanLook(p.look), name: p.name };
  drawRestyle();
}
function drawRestyle() {
  openSheet('restyle', `<h2>🎨 Change look</h2>${designerHTML(S.design)}
    <div class="row"><button class="btn gray" data-a="close">Cancel</button><button class="btn go" data-a="saveLook">✅ Save</button></div>`);
}
async function familySheet() {
  openSheet('family', '<h2>👥 Friends’ pets</h2><p class="soft">Looking for pets…</p>');
  try {
    S.family = await api.family();
  } catch (e) { if (sheetOpen === 'family') openSheet('family', `<h2>👥 Friends’ pets</h2><p class="msg">${esc(friendly(e))}</p><div class="row"><button class="btn" data-a="close">Close</button></div>`); return; }
  if (sheetOpen !== 'family') return;
  wantAvatars(S.family.map((f) => f.owner));
  drawFamily();
}
function drawFamily() {
  const t = now();
  const rows = S.family.map((f, i) => {
    const p = P.settle(f, t), st = P.stageOf(p), m = P.mood(p);
    const mine = f.owner === meId();
    const face = p.paused_at ? '⏸️' : { egg: '🥚', sick: '🤒', sleeping: '😴', sad: '😢', okay: '🙂', happy: '😄' }[m];
    return `<button class="fam" data-a="visit" data-v="${i}">
      <span class="mini">${st.id === 'egg' ? eggSVG(p.look) : petSVG({ look: p.look, stage: st.id, mood: m === 'sad' ? 'okay' : m, hat: p.hat, extra: p.extra })}</span>
      <span class="who"><b>${esc(p.name)} ${face}</b><span>${avatarHTML(f.owner, '🙂', '26px')} ${esc(f.owner_name)}${mine ? ' (you)' : ''}</span><span>${st.name}${p.hatched_at ? ` · 🔥 ${p.streak} · ❤️ ${p.hearts_got}` : ''}</span></span>
      <span class="go">${mine ? '🏠' : f.sent_today ? '💖' : '➡️'}</span></button>`;
  }).join('') || '<p class="soft">No friends’ pets yet. Add friends with 👥 Friends on the home page, then visit their pets here!</p>';
  openSheet('family', `<h2>👥 Friends’ pets</h2><p class="soft" style="font-size:16px">Tap a pet to visit and send it ❤️ (once a day each).</p>${rows}<div class="row"><button class="btn" data-a="close">Close</button></div>`);
}

function showGrew(stageId) {
  const p = live(), st = P.STAGES.find((s) => s.id === stageId);
  confetti(); sfx.yay();
  openSheet('grew', `<h2>🎉 ${esc(p.name)} grew up!</h2>
    <div class="preview">${petSVG({ look: p.look, stage: stageId, mood: 'joy', hat: p.hat, extra: p.extra })}</div>
    <p style="font-size:24px">Now a <b>${st.name}</b>! Thanks for looking after ${esc(p.name)} so well.</p>
    <div class="row"><button class="btn go" data-a="close">Yay! 🎉</button></div>`);
}
function checkHearts() {
  if (!S.pet || !S.hearts.length) return;
  const k = 'heartsSeen.' + (meId() || '');
  const seen = store.get(k, null);
  const fresh = S.hearts.filter((h) => !seen || Date.parse(h.at) > Date.parse(seen));
  store.set(k, S.hearts[0].at);
  if (!seen || !fresh.length) return; // the very first time, don't show old ones
  wantAvatars(fresh.map((h) => h.from));
  setTimeout(() => {
    if (sheetOpen) return;
    sfx.love();
    openSheet('hearts', `<h2>💌 Love from your friends!</h2>
      ${fresh.map((h) => `<p style="font-size:22px">${avatarHTML(h.from, '🙂', '36px')} <b>${esc(h.name)}</b> sent ${esc(S.pet.name)} ❤️</p>`).join('')}
      <div class="row"><button class="btn go" data-a="close">Aww! 💖</button></div>`);
  }, 700);
}

// ───────── the egg ─────────
async function tapEgg() {
  if (S.busy) return;
  S.eggTaps++;
  const box = $('petBox');
  box.classList.remove('wobble'); void box.offsetWidth; box.classList.add('wobble');
  sfx.pop();
  if (S.eggTaps < 5) { renderPet(); $('speech').textContent = speechFor(live()); return; }
  const r = await act('hatch');
  if (!r) { S.eggTaps = 4; return; }
  S.eggTaps = 0;
  confetti(80); sfx.yay(); joy(2000);
  const p = live();
  setTimeout(() => openSheet('hatched', `<h2>🎉 Say hi to ${esc(p.name)}!</h2>
    <div class="preview">${petSVG({ look: p.look, stage: 'baby', mood: 'joy' })}</div>
    <p>Come back <b>once a day</b> to fill up the 4 bars:</p>
    <p style="font-size:24px">🍎 Food · 🎾 Fun · 🛁 Clean · 💤 Sleep</p>
    <p class="soft">Full bars last until tomorrow. Going away? Tap ⏸️ Pause.</p>
    <div class="row"><button class="btn go" data-a="close">Let’s go! 🐾</button></div>`), 1200);
}

// ───────── petting ─────────
let lastPetCall = 0;
function petPet(e) {
  const p = S.screen === 'visit' ? S.visit : live();
  if (!p) return;
  if (S.screen === 'egg') { tapEgg(); return; }
  const c = petCenter();
  if (p.sleeping) { sfx.snore(); floatAt('💤', c.x, c.y - 40); return; }
  if (p.sick) { floatAt('🤒', c.x, c.y - 40); toast('I need medicine… 💊'); return; }
  sfx.love(); joy(1200);
  floatAt(['💖', '💕', '✨', '💗'][Math.floor(Math.random() * 4)], c.x, c.y - 30, 3);
  if (S.screen === 'room' && Date.now() - lastPetCall > 4000) { lastPetCall = Date.now(); act('pet', '', { quiet: true }); }
}


// ───────── 🎓 learn to play ─────────
// A pretend pet (Sprout) that only lives in memory: the coach (pinochle/js/coach.js) shows how to feed it, give it a
// bath, cuddle it and put it to bed, then explains the daily visits. Your real pet isn't touched, and comes back after.
const coach = new window.JGCoach({ name: '🐣 Pocket Pet', avoid: '#actions', onExit: () => endLesson() });
let lesson = null;   // { saved: your real pet and screen, pet: Sprout, intro, did: {} }
const lessonApi = {
  reply(result) { return { pet: lesson.pet, now: new Date().toISOString(), result: result || {}, hearts: [] }; },
  async get() { lesson.pet = P.settle(lesson.pet, Date.now()); return this.reply(); },
  async create() { throw new Error('Not in practice.'); },
  async act(a, arg) { const r = P.act(lesson.pet, a, arg, Date.now(), TZ); lesson.pet = r.pet; return this.reply(r.result); },
  async family() { return []; },
  async heart() { return { ok: true, already: true }; },
};
const LINTRO = [
  { title: '🐣 Welcome to Pocket Pet!', body: '<p>You get your very own pet! It hatches from an egg and grows up as you look after it.</p><p>Let’s practice with <b>Sprout</b>, a pretend pet. Your real pet is safe!</p>' },
  { title: '📊 The bars', body: '<p>The bars show what your pet needs: 🍎 food, 🎾 fun, 🛁 clean and 💤 energy.</p><p>Green is good. Red means it needs you! The bars go down slowly over the day.</p>' },
];
function startLesson() {
  if (lesson) return;
  const t = Date.now(), day = P.localDay(t, TZ);
  const pet = { ...P.createPet('lesson', 'Sprout', { shape: 'bunny', color: 6, pattern: 'belly', eyes: 'sparkle' }, t, TZ),
    hatched_at: new Date(t - 2 * 86400000).toISOString(), care_days: 2, streak: 2, last_care_day: null, gift_day: day,
    food: 25, fun: 40, clean: 35, energy: 70, coins: 10 };
  lesson = { saved: { pet: S.pet, screen: S.screen, visit: S.visit, hearts: S.hearts, api }, pet, intro: 0, did: {} };
  api = lessonApi;
  S.pet = pet; S.screen = 'room'; S.visit = null; S.hearts = [];
  render();
}
function endLesson(then) {
  if (!lesson) return;
  const sv = lesson.saved; lesson = null;
  coach.close(); closeSheet(); endGame();
  api = sv.api; S.pet = sv.pet; S.screen = sv.screen; S.visit = sv.visit; S.hearts = sv.hearts;
  render();
  if (then === 'again') startLesson();
}
const LESSON_ORDER = ['feed', 'clean', 'pet', 'sleep'];
const lessonNext = () => LESSON_ORDER.find((k) => !lesson.did[k]);
function lessonAllows(a, v) {
  if (['close', 'sound', 'help', 'menu'].includes(a)) return true;
  if (lesson.intro < LINTRO.length) { toast('Tap Next ▶️ in the tip box first.'); return false; }
  const want = lessonNext();
  const ok = (want === 'feed' && (a === 'feedMenu' || (a === 'feed' && v === 'meal')))
    || (want === 'clean' && a === 'clean')
    || (want === 'pet' && (a === 'playMenu' || a === 'petMe'))
    || (want === 'sleep' && a === 'sleep');
  if (ok) {
    const done = { feed: a === 'feed', clean: a === 'clean', pet: a === 'petMe', sleep: a === 'sleep' }[want];
    if (done) setTimeout(() => { if (lesson) { lesson.did[want] = true; coach.show(lessonTip()); } }, 900);
  } else toast('In practice, tap what the 👆 shows.');
  return ok;
}
function lessonTip() {
  const i = lesson.intro;
  if (i < LINTRO.length) return { ...LINTRO[i], step: `${i + 1}/${LINTRO.length}`, next: () => { lesson.intro++; coach.show(lessonTip()); }, back: i ? () => { lesson.intro--; coach.show(lessonTip()); } : null };
  const want = lessonNext();
  if (!want) return { title: '🎉 Sprout is happy!', where: 'top',
    body: '<p>Come back <b>once a day</b> to look after your pet. Each day you visit, it grows a little and your 🔥 streak goes up!</p><p>Play games to win 🪙 coins for hats and rooms in the 🛍️ Shop. Going away? Tap ⏸️ <b>Pause</b>.</p>',
    buttons: [['👍 Got it', () => endLesson()], ['🔁 Practice again', () => endLesson('again')]] };
  if (want === 'feed') return sheetOpen === 'feed'
    ? { title: '🍲 Dinner time', point: '[data-a="feed"][data-v="meal"]', body: '<p>Dinner is free and fills the tummy. Treats cost coins. Tap <b>Dinner</b>.</p>' }
    : { title: '🍎 Sprout is hungry!', point: '#actions [data-a="feedMenu"]', body: '<p>The 🍎 bar is red. Tap <b>Feed</b>.</p>' };
  if (want === 'clean') return { title: '🛁 Bath time', point: '#actions [data-a="clean"]', body: '<p>Yum! Now Sprout is a bit messy. 💩 Tap <b>Bath</b> to clean up.</p>' };
  if (want === 'pet') return sheetOpen === 'play'
    ? { title: '🤗 Cuddle', point: '[data-a="petMe"]', body: '<p>Games like 🫧 Bubble Pop fill the fun bar <b>and</b> win coins. For now, tap <b>Cuddle</b>.</p>' }
    : { title: '🎾 Play time', point: '#actions [data-a="playMenu"]', body: '<p>Sprout wants to have fun! Tap <b>Play</b>.</p>' };
  return { title: '💤 Bedtime', point: '#actions [data-a="sleep"]', body: '<p>All fed, clean and happy. Tap <b>Sleep</b>: a sleeping pet stays happy for longer. Wake it with ☀️ next time.</p>' };
}

// ───────── mini-games ─────────
let G = null;
function endGame() { if (G?.timer) clearInterval(G.timer); if (G?.raf) cancelAnimationFrame(G.raf); G = null; $('game').classList.remove('show'); $('game').innerHTML = ''; }
function coinsLeft() { const p = live(); return p.play_day === today() ? Math.max(0, P.PLAY_COINS_PER_DAY - p.play_coins) : P.PLAY_COINS_PER_DAY; }
async function finishGame(score, msg) {
  const shown = Math.min(score, P.PLAY_COINS_PER_GAME, coinsLeft());
  if (G?.timer) clearInterval(G.timer);
  if (G?.raf) cancelAnimationFrame(G.raf);
  const p = live();
  $('game').innerHTML = `<div class="gmid"><h2>${msg}</h2>
    <div class="gpet">${petSVG({ look: p.look, stage: P.stageOf(p).id, mood: 'joy', hat: p.hat, extra: p.extra })}</div>
    <p style="font-size:26px;font-weight:900">${shown ? `+${shown} 🪙` : 'No more coins today, but so much fun!'} · 🎾 Fun up!</p>
    <button class="btn go" data-a="gameDone">Yay! 🎉</button></div>`;
  sfx.yay(); confetti(40);
  G = { done: true };
  const r = await act('play', score, { quiet: true });
  if (r && r.coins) floatAt('🪙', innerWidth - 120, 40, 3);
}

function startBubbles() {
  endGame(); closeSheet();
  const el = $('game'); el.classList.add('show');
  el.innerHTML = `<div class="ghud"><span class="pill" id="gTime">⏱ 20</span><span class="pill" id="gScore">🫧 0</span><button class="icon" data-a="quitGame" aria-label="Stop">✖️</button></div><div id="gArea" style="position:absolute;inset:0"></div>`;
  const area = $('gArea');
  G = { score: 0, left: 20, bubbles: [], last: performance.now(), spawn: 0 };
  G.timer = setInterval(() => { G.left--; $('gTime').textContent = `⏱ ${G.left}`; if (G.left <= 0) finishGame(G.score, `You popped ${G.pops || 0} bubbles! 🫧`); }, 1000);
  const tick = (t) => {
    if (!G || G.done) return;
    const dt = Math.min(0.05, (t - G.last) / 1000); G.last = t;
    G.spawn -= dt;
    const H = area.clientHeight, W = area.clientWidth;
    if (G.spawn <= 0) {
      G.spawn = 0.45 + Math.random() * 0.3;
      const size = 70 + Math.random() * 50, gold = Math.random() < 0.12;
      const b = document.createElement('div');
      b.className = 'gbub' + (gold ? ' gold' : '');
      b.style.width = b.style.height = size + 'px';
      const o = { el: b, x: Math.random() * (W - size), y: H + 10, v: 110 + Math.random() * 90 + (20 - G.left) * 4, size, gold, wob: Math.random() * 6 };
      b.onpointerdown = (e) => { e.preventDefault(); popBubble(o); };
      area.append(b); G.bubbles.push(o);
    }
    for (const o of G.bubbles) {
      o.y -= o.v * dt; o.wob += dt * 2;
      o.el.style.transform = `translate(${o.x + Math.sin(o.wob) * 12}px, ${o.y}px)`;
    }
    G.bubbles = G.bubbles.filter((o) => { if (o.y < -o.size) { o.el.remove(); return false; } return true; });
    G.raf = requestAnimationFrame(tick);
  };
  G.raf = requestAnimationFrame(tick);
}
function popBubble(o) {
  if (!G || G.done || o.popped) return;
  o.popped = true; o.el.remove(); G.bubbles = G.bubbles.filter((b) => b !== o);
  G.score += o.gold ? 3 : 1; G.pops = (G.pops || 0) + 1;
  $('gScore').textContent = `🫧 ${G.pops} · 🪙 ${Math.min(G.score, P.PLAY_COINS_PER_GAME)}`;
  sfx.pop();
  const s = $('game').getBoundingClientRect();
  const fx = document.createElement('div'); fx.className = 'float'; fx.textContent = o.gold ? '+3 ⭐' : '+1';
  fx.style.left = `${o.x + o.size / 2 - 20}px`; fx.style.top = `${o.y}px`; fx.style.fontWeight = '900';
  $('gArea').append(fx); setTimeout(() => fx.remove(), 1400);
  void s;
}

function startWhich() {
  endGame(); closeSheet();
  $('game').classList.add('show');
  G = { round: 0, right: 0, score: 0, waiting: false };
  drawWhich('', '');
}
function drawWhich(gaze, note) {
  const p = live();
  $('game').innerHTML = `<div class="ghud"><span class="pill">👀 ${Math.min(G.round + 1, 5)} / 5</span><span class="pill">⭐ ${G.right}</span><button class="icon" data-a="quitGame" aria-label="Stop">✖️</button></div>
    <div class="gmid"><h2>${note || `Which way will ${esc(p.name)} look?`}</h2>
    <div class="gpet">${petSVG({ look: p.look, stage: P.stageOf(p).id, mood: note && note.startsWith('Yes') ? 'joy' : 'happy', hat: p.hat, extra: p.extra, gaze })}</div>
    <div class="lr"><button data-a="which" data-v="left" ${G.waiting ? 'disabled' : ''}>⬅️</button><button data-a="which" data-v="right" ${G.waiting ? 'disabled' : ''}>➡️</button></div></div>`;
}
function guessWhich(dir) {
  if (!G || G.waiting || G.done) return;
  const look = Math.random() < 0.5 ? 'left' : 'right';
  const ok = look === dir;
  G.waiting = true;
  if (ok) { G.right++; G.score += 5; sfx.yay(); } else sfx.nope();
  drawWhich(look, ok ? 'Yes! You got it! ⭐' : `Nope! It looked ${look === 'left' ? '⬅️' : '➡️'}`);
  setTimeout(() => {
    if (!G || G.done) return;
    G.round++; G.waiting = false;
    if (G.round >= 5) finishGame(G.score, `You guessed ${G.right} of 5! 👀`);
    else drawWhich('', '');
  }, 1100);
}

// ───────── taps ─────────
async function onAction(a, v, el) {
  const p = live();
  if (lesson && !lessonAllows(a, v)) return;
  switch (a) {
    case 'learn': closeSheet(); startLesson(); return;
    case 'close': closeSheet(); return;
    case 'menu': if (lesson) { coach.exit(); return; } menuSheet(); return;
    case 'help': helpSheet(); return;
    case 'book': bookSheet(); return;
    case 'family': familySheet(); return;
    case 'retry': load(); return;
    case 'sound': S.sound = !S.sound; store.set('sound', S.sound); menuSheet(); return;
    case 'avatar': closeSheet(); await openAvatarBuilder(); render(); return;
    case 'signOut':
      if (sheetOpen !== 'signOutAsk') {
        openSheet('signOutAsk', `<h2>🔑 Sign out?</h2><p>Your pet stays safe on your account. Sign in again any time.</p><div class="row"><button class="btn gray" data-a="close">Stay</button><button class="btn" data-a="signOut">Sign out</button></div>`);
        return;
      }
      closeSheet(); await signOut(); S.pet = null; S.screen = 'signin'; render(); return;
    case 'signIn': {
      S.form.name = $('fName')?.value || ''; S.form.pin = $('fPin')?.value || '';
      S.msg = v === '1' ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(S.form.name, S.form.pin, v === '1'); S.form.pin = ''; S.msg = ''; toast(`Hi ${account.user?.name}! 👋`); await load(); }
      catch (e) { S.msg = e.message; render(); }
      return;
    }
    case 'design': {
      if (sheetOpen === 'restyle' || S.screen === 'create') {
        const nm = $('dName'); if (nm) S.design.name = nm.value;
        S.design[el.dataset.k] = el.dataset.k === 'color' ? Number(v) : v;
        sfx.pop();
        if (sheetOpen === 'restyle') { const top = $('sheet').scrollTop; drawRestyle(); $('sheet').scrollTop = top; } else { const pg = document.querySelector('.page'); const top = pg?.scrollTop; render(); if (pg) document.querySelector('.page').scrollTop = top; }
      }
      return;
    }
    case 'makePet': {
      S.design.name = $('dName')?.value || '';
      if (!S.design.name.trim()) { S.msg = 'Give your pet a name!'; render(); $('dName')?.focus(); return; }
      S.msg = '';
      try { apply(await api.create(S.design.name.trim(), P.cleanLook(S.design))); S.eggTaps = 0; sfx.yay(); render(); }
      catch (e) { S.msg = friendly(e); render(); }
      return;
    }
    case 'restyle': restyleSheet(); return;
    case 'saveLook': {
      const nm = ($('dName')?.value || '').trim();
      if (!nm) { toast('Give your pet a name!'); return; }
      closeSheet();
      await act('style', JSON.stringify(P.cleanLook(S.design)), { quiet: true });
      if (nm !== live().name) await act('rename', nm, { quiet: true });
      joy(); toast('Looking good! ✨');
      return;
    }
    case 'feedMenu': if (p.sick) return nudgeSick(); if (p.sleeping) return toast('Shh! Wake me up first. ☀️'); feedSheet(); return;
    case 'playMenu': if (p.sick) return nudgeSick(); if (p.sleeping) return toast('Shh! Wake me up first. ☀️'); playSheet(); return;
    case 'feed': {
      const from = el.getBoundingClientRect();
      const emoji = v === 'meal' ? ['🍲', '🥕', '🍎', '🍝', '🥦'][Math.floor(Math.random() * 5)] : P.item(v).emoji;
      closeSheet();
      const r = await act('feed', v);
      if (r) { flyToPet(emoji, { x: from.left + from.width / 2, y: from.top }); setTimeout(() => { sfx.chomp(); chomp(); }, 600); setTimeout(() => joy(), 1800); }
      return;
    }
    case 'clean': {
      if (p.sick) return nudgeSick();
      const r = await act('clean');
      if (r) { sfx.splash(); const c = petCenter(); for (let i = 0; i < 14; i++) setTimeout(() => floatAt('🫧', c.x, c.y + 20), i * 60); setTimeout(() => joy(), 700); }
      return;
    }
    case 'sleep': if (p.sick) return nudgeSick(); if (await act('sleep')) { sfx.snore(); toast('Night night! 💤 A sleeping pet is happy for even longer.'); } return;
    case 'wake': if (await act('wake')) { sfx.yay(); joy(); } return;
    case 'pauseAsk':
      if (p.sick) return nudgeSick();
      openSheet('pause', `<h2>⏸️ Going away?</h2>
        <div class="preview">${petSVG({ look: p.look, stage: P.stageOf(p).id, mood: 'sleeping', hat: p.hat, extra: p.extra })}</div>
        <p style="font-size:21px">Pause ${esc(p.name)} while you’re away. <b>Nothing changes</b> until you come back and tap ▶️ <b>I’m back!</b></p>
        <p class="soft">Your streak stays safe. Fill up the bars first so ${esc(p.name)} is happy when you’re back!</p>
        <div class="row"><button class="btn gray" data-a="close">Not now</button><button class="btn go" data-a="pause">⏸️ Pause</button></div>`);
      return;
    case 'pause': closeSheet(); if (await act('pause')) { sfx.snore(); toast(`${p.name} is paused. See you soon! 👋`); } return;
    case 'unpause': if (await act('unpause')) { sfx.yay(); confetti(40); joy(2000); toast('Welcome back! 🎉'); } return;
    case 'medicine': if (await act('medicine')) { sfx.yay(); confetti(30); joy(2000); toast('All better! 💖'); } return;
    case 'gift': {
      const r = await act('gift');
      if (!r) return;
      sfx.yay(); confetti(70);
      const it = r.item ? P.item(r.item) : null;
      openSheet('gift', `<h2>🎁 A present!</h2><p style="font-size:60px;margin:6px">🪙${it ? ` ${it.emoji}` : ''}</p>
        <p style="font-size:24px">You got <b>${r.coins} coins</b>${it ? ` and a <b>${esc(it.name)}</b>! Wear it from the 🛍️ Shop.` : '!'}</p>
        <p class="soft">Come back tomorrow for another one!</p><div class="row"><button class="btn go" data-a="close">Yay! 🎉</button></div>`);
      return;
    }
    case 'shop': shopSheet(); return;
    case 'shopTab': S.shopTab = v; shopSheet(); return;
    case 'shopItem': {
      const tab = S.shopTab;
      const owned = v === '' || v === 'home' || p.items.includes(v);
      if (!owned) { confirmBuy(v); return; }
      const r = tab === 'room' ? await act('room', v, { quiet: true }) : v ? await act('wear', v, { quiet: true }) : await act('unwear', tab, { quiet: true });
      if (r) { sfx.pop(); if (tab !== 'room') joy(); }
      shopSheet(); return;
    }
    case 'buy': {
      const r = await act('buy', v);
      if (r) {
        const c = P.item(v); sfx.yay(); confetti(30);
        await act(c.kind === 'room' ? 'room' : 'wear', v, { quiet: true });
        closeSheet(); joy(); toast(`${c.emoji} ${c.name}! ✨`);
      }
      return;
    }
    case 'petMe': closeSheet(); petPet(); return;
    case 'game': if (v === 'bubbles') startBubbles(); else startWhich(); return;
    case 'which': guessWhich(v); return;
    case 'quitGame': if (G && !G.done) finishGame(G.score || 0, 'Good game! 🎉'); return;
    case 'gameDone': endGame(); joy(); return;
    case 'visit': {
      const f = S.family[Number(v)];
      if (!f) return;
      closeSheet();
      if (f.owner === meId()) return;
      S.visit = P.settle(f, now()); S.visit.owner = f.owner; S.visit.owner_name = f.owner_name; S.visit.sent_today = f.sent_today;
      S.screen = 'visit'; render(); return;
    }
    case 'home': S.visit = null; S.screen = S.pet?.hatched_at ? 'room' : S.pet ? 'egg' : 'create'; render(); return;
    case 'heart': {
      if (S.busy || !S.visit) return;
      S.busy = true;
      try {
        const r = await api.heart(S.visit.owner);
        S.visit.sent_today = true;
        if (!r.already) { S.visit.fun = Math.min(100, S.visit.fun + P.HEART_FUN); const c = petCenter(); floatAt('❤️', c.x, c.y, 8); sfx.love(); joy(1800); }
        const f = S.family.find((x) => x.owner === S.visit.owner); if (f) f.sent_today = true;
        render();
      } catch (e) { toast(friendly(e)); } finally { S.busy = false; }
      return;
    }
    case 'skip': {
      const d = demoApi.load(); d.shift += Number(v) * 3600000; demoApi.save(d); closeSheet(); apply(await api.get()); render(); toast(`⏩ ${v} hours later…`); return;
    }
    case 'demoReset': store.set('demo', { pet: null, shift: 0, sent: {} }); closeSheet(); load(); return;
    default:
  }
}
function nudgeSick() { sfx.nope(); toast('I have a tummy ache… 🤒 Medicine first! 💊'); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.tagName === 'A') return;
  e.preventDefault();
  onAction(el.dataset.a, el.dataset.v ?? '', el);
});
$('petBox').addEventListener('click', (e) => petPet(e));
$('overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && !['hatched', 'grew', 'gift', 'hearts'].includes(sheetOpen)) closeSheet(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (S.screen === 'signin' && (e.target.id === 'fPin' || e.target.id === 'fName')) onAction('signIn', '0');
});

// Keep the bars moving, and pick up changes made on another device when the page comes back.
setInterval(() => { if (['room', 'egg', 'visit'].includes(S.screen) && !sheetOpen) render(); }, 20000);
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.pet || S.screen === 'visit' || G) return;
  try { apply(await api.get()); render(); } catch { /* offline: keep what we have */ }
});
onAvatars(() => { if (sheetOpen === 'family') drawFamily(); });

if (DEMO) toast('Demo mode: saved on this device only');
load();
