// Word Garden: the screens. The rules are in engine.js (window.WordGarden).
// Sign-in and avatars use Pinochle's shared code, so one account works in every game.
// Online games use the shared take-your-time games code (../pinochle/js/async.js): each move is saved in Supabase,
// and the other players move whenever they can.
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { friendButton } from '../pinochle/js/lobbyhelp.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { listGames, getGame, createGame, makeMove, friendPeople, hideGame, watchGames, notifications, setBadge, timeLeft, LIMIT, setLimit } from '../pinochle/js/async.js';
import { limitHTML } from '../pinochle/js/rivals.js';
import { usageStart } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice game (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';

const W = window.WordGarden;
const GAME = 'word-garden', LABEL = '🌻 Word Garden';
const SOLO_KEY = 'wordGarden.v1.solo', SETUP_KEY = 'wordGarden.v1.setup', REPORTED_KEY = 'wordGarden.v1.reported', SEEN_KEY = 'wordGarden.v1.seenOver';
const BOTS = [{ name: 'Sunny', face: '🌞' }, { name: 'Clover', face: '🍀' }, { name: 'Basil', face: '🌿' }];
const ONLINE_HINTS = 3;
const BONUS_LABEL = { 1: '2L', 2: '3L', 3: '2W', 4: '3W' };

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };

let screen = 'menu';
let G = null;        // the open game: { mode: 'solo' | 'online', state, row (online), me (my seat) }
let rack = [];       // my rack tiles not on the board: [{ id, ch }] in the order shown
let placed = [];     // tiles I put on the board this turn: [{ id, base ('?' or a letter), ch, i }]
let sel = null;      // the rack tile picked (its id)
let uid = 1;
let busy = false;    // saving a move or the computer is thinking
let zoom = false;
let lastTiles = new Set(), newTiles = new Set();
let hintTiles = new Set();
let stopWatch = null;
let online = { games: null, error: '', people: null, pick: [], loading: false };
let setup = Object.assign({ bots: 1, level: 'easy', layout: 'small', words: 'everyday' }, load(SETUP_KEY, {}));
const form = { signName: account.user?.name || '', pin: '', msg: '', showSignIn: false };
let pushState = 'off';

// ───────── word lists (fetched when first needed, then kept)
const lists = {};
function wordList(key) {
  if (!lists[key]) {
    const L = (lists[key] = {});
    L.p = fetch(key === 'common' ? W.COMMON_FILE : W.WORD_LISTS[key].file).then((r) => { if (!r.ok) throw new Error('Couldn’t load the word list.'); return r.text(); })
      .then((t) => { L.text = t; L.set = W.loadWords(t); return L; })
      .catch((e) => { delete lists[key]; throw e; });
  }
  return lists[key].p;
}
function trieFor(key) {
  const L = lists[key];
  if (!L.trie) L.trie = W.buildTrie(L.text.split('\n').filter(Boolean));
  return L.trie;
}
const dict = () => lists[G?.state.words]?.set || null;

// ───────── little helpers
function toast(t, ms = 2400) {
  const el = $('#toast');
  el.textContent = t; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), ms);
}
function petals(n = 40) {
  const fx = $('#fx'), set = ['🌸', '🌼', '🌻', '🌷', '🍀', '🌈', '⭐'];
  for (let k = 0; k < n; k++) {
    const p = document.createElement('div');
    p.className = 'petal'; p.textContent = set[k % set.length];
    p.style.left = Math.random() * 100 + 'vw'; p.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
    fx.appendChild(p); setTimeout(() => p.remove(), 6500);
  }
}
let overlayDone = null;
function overlay(html, onDone) {
  const ov = $('#ov');
  ov.innerHTML = `<div class="panel">${html}</div>`;
  ov.classList.add('on');
  overlayDone = onDone || null;
}
function closeOverlay(v) {
  $('#ov').classList.remove('on'); $('#ov').innerHTML = '';
  const f = overlayDone; overlayDone = null;
  if (f) f(v);
}
function ask(title, text, yes = '✅ Yes', no = '✖️ No', yesClass = 'green') {
  return new Promise((res) => overlay(`<h2>${title}</h2>${text ? `<p style="text-align:center">${text}</p>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn gray" data-ov="0">${no}</button><button class="btn ${yesClass}" data-ov="1">${yes}</button></div>`, (v) => res(v === '1')));
}

const me = () => G?.me ?? 0;
const myTurn = () => G && !G.state.over && G.state.turn === me() && !G.state.players[me()].bot;
// 📌 Planning: in an online game, while someone else is moving, I can lay tiles out on the board to save a word for my
// turn. The plan is kept only on this device (localStorage, per account and game), never sent to the others.
const canPlan = () => G && G.mode === 'online' && !G.lesson && !G.state.over && !myTurn() && !G.state.out?.[me()];
const canPlace = () => (myTurn() || canPlan()) && !busy;
const PLAN_KEY = 'wordGarden.v1.plan.';
const planKey = () => (G?.mode === 'online' && account.user ? PLAN_KEY + account.user.id + '.' + G.row.id : null);
function savePlan() {
  const k = planKey();
  if (!k || G.state.over) return;
  if (!placed.length) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } return; }
  store(k, { tiles: placed.map((p) => ({ base: p.base, ch: p.ch, i: p.i })), t: Date.now() });
}
function clearPlan() { const k = planKey(); if (k) try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
// Put a saved plan back on the board (after syncRack(true)). Returns how many tiles couldn’t go back on their square.
function restorePlan() {
  const k = planKey(), saved = k && load(k, null);
  if (!saved?.tiles?.length || G.state.over) return 0;
  let bumped = 0;
  for (const x of saved.tiles) {
    const t = rack.find((r) => r.ch === x.base);
    if (!t) continue;   // that tile isn’t in my rack any more
    if (G.state.board[x.i] !== '.' || placed.some((p) => p.i === x.i)) { bumped++; continue; }
    rack = rack.filter((r) => r !== t);
    placed.push({ id: t.id, base: x.base, ch: x.ch, i: x.i });
  }
  if (bumped) savePlan();
  return bumped;
}
const playerFace = (p, k) => (p.bot ? (BOTS.find((b) => b.name === p.name)?.face || '🤖')
  : (p.id && p.id.length > 20 ? avatarHTML(p.id, initial(p.name), '100%') : initial(p.name)));
const initial = (name) => esc((name || '?').trim()[0]?.toUpperCase() || '?');
const nameOf = (k) => (k === me() ? 'You' : G.state.players[k].name);

// ───────── the rack: keep my tiles' order between renders
function syncRack(force) {
  const want = G.state.racks[me()] || '';
  const have = [...rack.map((t) => t.ch), ...placed.map((p) => p.base)].sort().join('');
  if (!force && have === [...want].sort().join('')) {
    // same tiles: keep them, but take back any I had on a square someone else just filled
    let bumped = 0;
    for (const p of [...placed]) if (G.state.board[p.i] !== '.') { placed = placed.filter((x) => x !== p); rack.push({ id: p.id, ch: p.base }); bumped++; }
    if (bumped) savePlan();
    return bumped;
  }
  const keep = [];
  const left = [...want];
  for (const t of rack) { const k = left.indexOf(t.ch); if (k >= 0) { keep.push(t); left.splice(k, 1); } }
  rack = [...keep, ...left.map((ch) => ({ id: uid++, ch }))];
  placed = []; sel = null; hintTiles.clear();
  return 0;
}
// The order I put my tiles in, kept on this device for each game, so it's still there when the game is opened again.
const ORDER_KEY = 'wordGarden.v1.order';
const orderKey = () => (G.mode === 'online' ? `${account.user?.id}.${G.row.id}` : G.state.id);
function saveOrder() {
  const k = orderKey(); if (!k || G.lesson) return;
  const all = load(ORDER_KEY, []).filter((x) => x[0] !== k);
  store(ORDER_KEY, [...all, [k, [...rack.map((t) => t.ch), ...placed.map((p) => p.base)].join('')]].slice(-40));
}
function restoreOrder() {
  const left = [...rack], out = [];
  for (const ch of load(ORDER_KEY, []).find((x) => x[0] === orderKey())?.[1] || '') { const k = left.findIndex((t) => t.ch === ch); if (k >= 0) out.push(...left.splice(k, 1)); }
  rack = [...out, ...left];
}
function recall() {
  for (const p of placed) rack.push({ id: p.id, ch: p.base });
  placed = []; sel = null; hintTiles.clear();
}

// ───────── screens
function header() {
  const play = screen === 'play';
  $('#top').innerHTML = `<a class="ibtn" href="../" aria-label="All games">🏠</a>
    ${play ? '<button class="ibtn" data-a="menu" aria-label="Menu">☰</button>' : ''}
    <h1>🌻 Word Garden</h1>
    ${play ? '<button class="ibtn" data-a="moves" aria-label="Moves so far">📜</button>' : ''}
    <button class="ibtn" data-a="help" aria-label="How to play">❓</button>`;
}

function render() {
  header();
  const v = $('#view');
  if (screen === 'play') { v.innerHTML = playHTML(); sizeBoard(); if (G?.lesson) coach.show(lessonTip()); return; }
  coach.close();
  v.innerHTML = `<div class="page">${screen === 'solo' ? soloHTML() : screen === 'new' ? newOnlineHTML() : menuHTML()}</div>`;
}

function menuHTML() {
  const saved = load(SOLO_KEY, null);
  const resume = saved && !saved.over ? `<button class="btn big green" data-a="resume">▶️ Keep playing <small style="font-weight:700">(${saved.players.slice(1).map((p) => p.name).join(', ')})</small></button>
    <div style="height:10px"></div>` : '';
  return `<div class="hero"><div class="big">🌻</div><p>Grow words in the garden! Make words with your letter tiles.</p></div>
    <div class="card"><h2>🤖 Play the computer</h2>${resume}
      <button class="btn big" data-a="soloSetup">🌱 New game</button></div>
    <div class="card"><h2>👥 Play friends online</h2>${onlineHTML()}</div>
    <div class="card">${accountHTML()}</div>
    <div class="row"><a class="btn gray" href="../">🏠 All games</a><button class="btn gray" data-a="help">❓ How to play</button>
      <a class="btn gray" href="../stats/">🏆 Leaderboard</a></div>
    <button class="btn big learn" data-a="learn" style="margin-top:14px">🎓 Learn to play</button>`;
}

function onlineHTML() {
  if (!account.enabled) return '<p class="soft">Accounts aren’t available right now.</p>';
  if (!account.user) return '<p class="soft" style="margin:0">Sign in below to play your friends online. You make your move, and they make theirs whenever they can.</p>';
  let h = '<button class="btn big blue" data-a="newOnline">➕ New game with friends</button>';
  if (online.error) h += `<p class="note">${esc(online.error)}</p>`;
  else if (!online.games) h += '<p class="soft">Loading your games…</p>';
  else if (!online.games.length) h += '<p class="soft">No games yet. Start one and pick who to play!</p>';
  else h += '<div class="glist" style="margin-top:12px">' + online.games.map(gameItem).join('') + '</div>';
  h += pushHTML();
  return h;
}
function gameItem(g) {
  const s = g.state, others = g.players.filter((p) => p.id !== account.user.id);
  const myIdx = s.players.findIndex((p) => p.id === account.user.id);
  let tag, cls = '';
  if (g.status === 'done') {
    const won = (g.winners || []).includes(account.user.id);
    tag = won ? '🏆 You won' : '🏁 Over';
  } else if (g.turn === account.user.id) { tag = '▶️ Your move'; cls = 'mine'; } else tag = `⏳ ${esc(g.players.find((p) => p.id === g.turn)?.name || '')}`;
  const score = s.scores ? `You ${s.scores[myIdx] ?? 0} · ` + others.map((p) => `${esc(p.name)} ${s.scores[s.players.findIndex((q) => q.id === p.id)] ?? 0}`).join(' · ') : '';
  return `<button class="gitem ${cls}" data-a="open" data-v="${g.id}"><span class="faces">${others.map((p) => `<span>${avatarHTML(p.id, initial(p.name), '100%')}</span>`).join('')}</span>
    <span class="who"><b>with ${others.map((p) => esc(p.name)).join(', ')}</b><span>${score}</span><span>${esc(g.summary || '')}</span>${g.status === 'active' && g.deadline ? `<span>⏰ ${esc(timeLeft(g))}</span>` : ''}</span><span class="tag">${tag}</span></button>`;
}
function pushHTML() {
  if (pushState === 'on') return '<p class="soft" style="margin:12px 0 0">🔔 Notifications are on for this device. <a href="../notifications/">Choose which</a> <button class="btn small gray" data-a="pushOff">Turn off</button></p>';
  if (pushState === 'install') return '<p class="note">🔔 To get a buzz when it’s your move on an iPhone or iPad: tap Share ⬆️ then “Add to Home Screen”, open James Games from there, and turn on notifications.</p>';
  if (pushState === 'denied') return '<p class="note">🔕 Notifications are blocked for James Games. Turn them on in Settings to get a buzz when it’s your move.</p>';
  if (pushState === 'unsupported') return '';
  return '<div style="margin-top:12px"><button class="btn small" data-a="pushOn">🔔 Tell me when it’s my move</button></div>';
}
function accountHTML() {
  if (!account.enabled) return '<p class="soft" style="margin:0">Accounts aren’t available right now. You can still play the computer!</p>';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
    <span style="flex:1">Playing as <b>${esc(account.user.name)}</b></span><button class="btn small gray" data-a="avatar">🎨 Avatar</button><button class="btn small gray" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><span style="flex:1">🔑 Sign in to play friends online and save your stats.</span><button class="btn small blue" data-a="showSignIn">Sign in</button></div>`;
  return `<p style="margin:0 0 8px;font-weight:800">🔑 Sign in with your James Games account</p>
    <input data-f="signName" placeholder="Name" value="${esc(form.signName)}" autocomplete="off" style="margin-bottom:8px">
    <input data-f="pin" type="password" inputmode="numeric" placeholder="PIN" value="${esc(form.pin)}">
    ${form.msg ? `<p class="msg">${esc(form.msg)}</p>` : ''}
    <div class="row" style="margin-top:8px"><button class="btn small gray" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn small blue" data-a="signIn" data-v="1">New account</button></div>`;
}

function choices(key, opts) {
  return `<div class="choices">${opts.map(([v, label, sub]) => `<button class="choice${setup[key] === v ? ' on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
}
const boardChoices = () => choices('layout', [['small', '🌱 Small', '11×11, quicker'], ['big', '🌳 Big', '15×15, longer']]);
const wordChoices = () => `<label class="lbl">Which words count? <button class="info" data-a="wordsInfo" aria-label="What do these mean?">❓</button></label>
  ${choices('words', [['everyday', W.WORD_LISTS.everyday.label, 'Real words people know'], ['all', W.WORD_LISTS.all.label, 'Odd ones like QI and ZA too']])}`;

function soloHTML() {
  return `<div class="card"><h2>🤖 Play the computer</h2>
    <label class="lbl">How many computer players?</label>${choices('bots', [[1, '🌞 1'], [2, '🌞🍀 2'], [3, '🌞🍀🌿 3']])}
    <label class="lbl">How good are they?</label>${choices('level', [['easy', '🐣 Easy', 'Short, simple words'], ['smart', '🦉 Smart', 'Their best word']])}
    <label class="lbl">Garden size</label>${boardChoices()}
    ${wordChoices()}
    <div style="height:16px"></div><button class="btn big green" data-a="startSolo">🌱 Start!</button>
    <div style="height:10px"></div><button class="btn big gray" data-a="menu">⬅️ Back</button></div>`;
}

function newOnlineHTML() {
  const ppl = online.people;
  const list = !ppl ? '<p class="soft">Loading your friends…</p>' : !ppl.length ? '<p class="soft">No friends yet. Add friends, then start a game with them!</p><button class="btn blue" data-a="friends">👥 Add friends</button>'
    : `<div class="people">${ppl.map((p) => `<button class="person${online.pick.includes(p.id) ? ' on' : ''}" data-a="pick" data-v="${p.id}"><span class="pf">${avatarHTML(p.id, initial(p.name), '100%')}</span>${esc(p.name)}</button>`).join('')}</div>`;
  return `<div class="card"><h2>👥 New game with friends</h2>
    <label class="lbl">Who do you want to play? (pick 1 to 3 of your friends)</label>${list}
    ${ppl && ppl.length ? '<button class="btn gray" data-a="friends" style="margin-top:8px">👥 Add more friends</button>' : ''}
    <label class="lbl">Garden size</label>${boardChoices()}
    ${wordChoices()}
    ${limitHTML(LIMIT, 'a')}
    <p class="soft" style="font-size:16px">You go first. Then everyone takes their turn whenever they can, and the game waits for them.</p>
    ${online.error ? `<p class="msg">${esc(online.error)}</p>` : ''}
    <button class="btn big green" data-a="startOnline" ${online.pick.length ? '' : 'disabled'}>🌱 Start the game</button>
    <div style="height:10px"></div><button class="btn big gray" data-a="menu">⬅️ Back</button></div>`;
}

// ───────── the play screen
function playHTML() {
  const s = G.state, bon = W.bonusMap(s.layout), n = s.n;
  const pend = new Map(placed.map((p) => [p.i, p]));
  let cells = '';
  for (let i = 0; i < n * n; i++) {
    const ch = s.board[i];
    let inner = '';
    if (ch !== '.') {
      const blank = ch >= 'a';
      inner = `<div class="tile${blank ? ' blank' : ''}${lastTiles.has(i) ? ' last' : ''}${newTiles.has(i) ? ' newin' : ''}">${ch.toUpperCase()}${blank ? '' : `<span class="v">${W.VALUES[ch]}</span>`}</div>`;
    } else if (pend.has(i)) {
      const p = pend.get(i), blank = p.ch >= 'a';
      inner = `<div class="tile pend${blank ? ' blank' : ''}${hintTiles.has(p.id) ? ' hint' : ''}${myTurn() ? '' : ' plan'}" data-pid="${p.id}">${p.ch.toUpperCase()}${blank ? '' : `<span class="v">${W.VALUES[p.ch]}</span>`}</div>`;
    } else if (BONUS_LABEL[bon[i]]) inner = BONUS_LABEL[bon[i]];
    cells += `<div class="sq b${bon[i]}" data-i="${i}">${inner}</div>`;
  }
  newTiles.clear();
  const chips = s.players.map((p, k) => `<div class="pchip${s.turn === k && !s.over ? ' turn' : ''}${s.out[k] ? ' out' : ''}"><span class="pf">${playerFace(p, k)}</span>
    <span class="nm">${esc(k === me() ? (p.bot ? p.name : 'You') : p.name)}</span><span class="sc">${s.scores[k]}</span></div>`).join('');
  return `<div id="play">
    <div class="boardwrap${zoom ? ' zoom' : ''}" id="bw"><div id="board" style="--n:${n}">${cells}</div></div>
    <div class="side">
      <div class="scores">${chips}<div class="bag" title="Tiles left in the bag">🎒 ${s.bag.length}</div></div>
      ${previewHTML()}
      ${rackHTML()}
      ${actionsHTML()}
    </div></div>`;
}
function previewHTML() {
  const s = G.state;
  if (s.over) return `<div class="preview good">🏁 ${overText()}</div>`;
  if (!myTurn()) {
    const who = s.players[s.turn];
    const wait = `<div class="wait">${who.bot ? `🤔 ${esc(who.name)} is thinking…` : `⏳ Waiting for ${esc(who.name)} to play.`}`;
    if (!canPlan()) return wait + '</div>';
    if (!placed.length) return wait + '<br><small>The game waits. 📌 Spot a word? Lay it out now for your turn.</small></div>';
    return wait + `</div><div class="preview plan">📌 ${planText()}</div>`;
  }
  if (!placed.length) return `<div class="preview">Your turn! ${sel === null ? 'Tap a tile, then a square.' : 'Now tap a square in the garden.'}</div>`;
  const d = dict();
  if (!d) return '<div class="preview">Loading the word list…</div>';
  const ev = W.evaluate(s, placed.map((p) => ({ i: p.i, ch: p.ch })), d);
  if (!ev.words.length || (ev.error && !ev.bad.length)) return `<div class="preview bad">${esc(ev.error)}</div>`;
  if (!ev.ok) return `<div class="preview bad">❌ ${esc(ev.error)}</div>`;
  return `<div class="preview good">✅ ${ev.words.map((w) => `${w.w} ${w.pts}`).join(' · ')}${ev.bingo ? ` · 🌈 Full Bloom +${W.BINGO}` : ''}</div>`;
}
// What the saved plan makes on the board as it is now.
function planText() {
  const d = dict();
  if (!d) return 'Saved for your turn.';
  const ev = W.evaluate(G.state, placed.map((p) => ({ i: p.i, ch: p.ch })), d);
  if (ev.ok) return `Saved for your turn: ${ev.words.map((w) => `${w.w} ${w.pts}`).join(' · ')}${ev.bingo ? ` · 🌈 +${W.BINGO}` : ''}`;
  return `Saved for your turn. Not a word yet: ${esc(ev.error)}`;
}
function rackHTML() {
  if (G.state.players[me()].bot) return '';
  const tiles = rack.map((t) => `<div class="tile${t.ch === '?' ? ' blank' : ''}${sel === t.id ? ' sel' : ''}" data-rid="${t.id}">${t.ch === '?' ? '' : t.ch}${t.ch === '?' ? '' : `<span class="v">${W.VALUES[t.ch]}</span>`}</div>`);
  for (let k = rack.length; k < W.RACK && k < rack.length + placed.length; k++) tiles.push('<div class="gap"></div>');
  return `<div class="rack" id="rack">${tiles.join('')}</div>`;
}
function actionsHTML() {
  const s = G.state;
  if (s.over) return `<div class="row"><button class="btn green" data-a="again">🔁 Play again</button><button class="btn gray" data-a="menu">☰ Menu</button></div>`;
  const mine = myTurn() && !busy;
  const ev = placed.length && dict() ? W.evaluate(s, placed.map((p) => ({ i: p.i, ch: p.ch })), dict()) : null;
  const hints = s.hints ? s.hints[me()] : null;
  return `<div class="actions">
    ${placed.length ? `<button class="btn gray" data-a="recall" ${busy ? 'disabled' : ''}>↩️<span class="lbl">${myTurn() ? 'Back' : 'Clear'}</span></button>`
      : `<button class="btn gray" data-a="shuffle">🔀<span class="lbl">Mix</span></button>`}
    <button class="btn blue" data-a="hint" ${mine && hints !== 0 ? '' : 'disabled'}>💡<span class="lbl">${hints === null ? 'Hint' : hints}</span></button>
    <button class="btn gray" data-a="more" ${busy ? 'disabled' : ''}>⋯<span class="lbl">More</span></button>
    <button class="btn green" data-a="play" ${mine && ev?.ok ? '' : 'disabled'}>${busy ? '⏳' : '▶️ Play'}${ev?.ok && myTurn() ? ` +${ev.score}` : ''}</button></div>`;
}
function overText() {
  const s = G.state, w = s.over.winners;
  if (w.length > 1) return `It’s a tie between ${w.map(nameOf).join(' and ')}!`;
  return w[0] === me() ? 'You won! 🎉' : `${esc(nameOf(w[0]))} won!`;
}

// Fit the board in its space (and let 🔍 make it bigger to scroll around).
function sizeBoard() {
  const bw = $('#bw'), board = $('#board');
  if (!bw || !board) return;
  const n = G.state.n, gap = 2, pad = 8;
  const w = bw.clientWidth, h = bw.clientHeight;
  let cell = Math.floor((Math.min(w, h) - pad - gap * (n - 1)) / n);
  if (zoom) cell = Math.max(cell, 46);
  board.style.setProperty('--cell', Math.max(16, cell) + 'px');
}
addEventListener('resize', () => { if (screen === 'play') sizeBoard(); });

// ───────── opening games
function seatOf(state) {
  if (!account.user) return 0;
  const k = state.players.findIndex((p) => p.id === account.user.id);
  return k < 0 ? 0 : k;
}
function lastMoveTiles(s) {
  const m = [...s.moves].reverse().find((x) => x.kind === 'play');
  return new Set(m ? m.tiles.map((t) => t[0]) : []);
}
async function openSolo(state) {
  stopWatching();
  G = { mode: 'solo', state, me: 0 };
  rack = []; placed = []; sel = null; hintTiles.clear();
  syncRack(true); restoreOrder();
  lastTiles = lastMoveTiles(state);
  screen = 'play'; zoom = false;
  history.replaceState(null, '', location.pathname);
  render();
  try { await wordList(state.words); } catch (e) { toast('😕 ' + e.message); }
  render();
  if (state.over) showOver(); else runBots();
}
async function openOnline(id) {
  stopWatching();
  if (!account.user) { toast('Sign in first to play online.'); screen = 'menu'; render(); return; }
  toast('Opening the game…', 1200);
  let row;
  try { row = await getGame(id); } catch (e) { toast('😕 ' + e.message); screen = 'menu'; render(); return; }
  if (!row) { toast('That game wasn’t found.'); screen = 'menu'; history.replaceState(null, '', location.pathname); render(); return; }
  G = { mode: 'online', row, state: row.state, me: seatOf(row.state) };
  wantAvatars(row.players.map((p) => p.id));
  rack = []; placed = []; sel = null; hintTiles.clear();
  syncRack(true); restoreOrder();
  const bumped = restorePlan();
  lastTiles = lastMoveTiles(G.state);
  screen = 'play'; zoom = false;
  history.replaceState(null, '', `${location.pathname}?g=${id}`);
  render();
  try { await wordList(G.state.words); } catch (e) { toast('😕 ' + e.message); }
  render();
  if (G.state.over) { clearPlan(); showOver(); }
  else if (placed.length || bumped) planNote(bumped);
  stopWatch = watchGames(() => refreshOnline(), id);
}
async function refreshOnline() {
  if (!G || G.mode !== 'online' || busy) return;
  let row;
  try { row = await getGame(G.row.id); } catch (e) { return; }
  if (!row || row.version === G.row.version || !G || G.row.id !== row.id) return;
  const before = G.state.moves.length, wasMine = myTurn();
  G.row = row; G.state = row.state;
  const bumped = syncRack();
  lastTiles = lastMoveTiles(G.state);
  let said = '';
  for (const m of G.state.moves.slice(before)) {
    if (m.kind === 'play') m.tiles.forEach((t) => newTiles.add(t[0]));
    said = moveText(m);
  }
  if (said) toast(said, 3200);
  if (screen === 'play') render();
  if (G.state.over) { clearPlan(); showOver(); }
  else if ((placed.length || bumped) && myTurn() && !wasMine) setTimeout(() => planNote(bumped, said), said ? 3300 : 0);
  else if (bumped) toast(`📌 A square in your plan was just taken. ${bumped === 1 ? 'That tile went' : 'Those tiles went'} back to your rack.`, 4000);
}
// Say how the saved plan looks now that it’s back (or now that it’s my turn).
function planNote(bumped, after) {
  if (!G || G.mode !== 'online' || screen !== 'play') return;
  const d = dict();
  const ev = placed.length && d ? W.evaluate(G.state, placed.map((p) => ({ i: p.i, ch: p.ch })), d) : null;
  const taken = bumped ? ` ${bumped} tile${bumped > 1 ? 's' : ''} went back to your rack: that square was taken.` : '';
  if (!myTurn()) { if (bumped) toast('📌' + taken, 4000); return; }
  if (ev?.ok && !bumped) toast(`📌 Your planned word still fits! Tap ▶️ Play for +${ev.score}.`, 4000);
  else if (placed.length) toast(`📌 Your planned word doesn’t fit any more.${taken} Move the tiles or tap ↩️ Back.`, 4500);
  else toast(`📌 Your planned word doesn’t fit any more.${taken}`, 4500);
}
function stopWatching() { if (stopWatch) { stopWatch(); stopWatch = null; } }
function moveText(m) {
  const who = nameOf(m.p);
  if (m.kind === 'play') return `${who === 'You' ? 'You' : who} played ${m.words[0]} for ${m.pts}${m.bingo ? ' 🌈 Full Bloom!' : ''}`;
  if (m.kind === 'swap') return `${who} swapped ${m.n} tile${m.n > 1 ? 's' : ''}`;
  if (m.kind === 'pass') return `${who} passed`;
  if (m.kind === 'out') return m.late ? `⏰ ${who} ran out of time` : `${who} gave up`;
  return '';
}

// ───────── making moves
async function commit(next, summary) {
  // next: the new state after my move (or a computer's, in solo games)
  if (G.mode === 'solo') {
    G.state = next; if (!G.lesson) store(SOLO_KEY, next);   // 🎓 practice is never saved
    return true;
  }
  busy = true; render();
  const s = next, ids = s.players.map((p) => p.id);
  try {
    const row = await makeMove(G.row, {
      state: s, summary, done: !!s.over, turn: s.over ? null : ids[s.turn],
      winners: s.over ? s.over.winners.map((k) => ids[k]) : null, resign: s.moves.at(-1)?.kind === 'out',
    });
    G.row = row; G.state = row.state;
    return true;
  } catch (e) {
    if (e.stale) {
      toast('😮 ' + e.message, 3000);
      busy = false;
      await refreshOnline();
      return false;
    }
    toast('😕 ' + e.message, 3500);
    return false;
  } finally { busy = false; }
}

async function doPlay() {
  if (!myTurn() || busy) return;
  const d = dict(), s = G.state, p = me();
  const tiles = placed.map((x) => ({ i: x.i, ch: x.ch }));
  const ev = W.evaluate(s, tiles, d);
  if (!ev.ok) { toast(ev.error); return; }
  let next;
  try { next = W.play(s, p, tiles, d); } catch (e) { toast(e.message); return; }
  const m = next.moves.at(-1);
  const ok = await commit(next, `${s.players[p].name} played ${m.words[0]} for ${m.pts}${m.bingo ? ' (🌈 Full Bloom!)' : ''}`);
  if (!ok) { render(); return; }
  clearPlan();
  placed = []; sel = null; hintTiles.clear();
  syncRack(true);
  lastTiles = lastMoveTiles(G.state);
  render();
  if (m.bingo) { petals(30); toast(`🌈 Full Bloom! +${W.BINGO}`); } else toast(`+${m.pts}! 🌱`, 1500);
  afterMove();
}
async function doPass() {
  if (!myTurn() || busy) return;
  if (!(await ask('⏭️ Skip your turn?', 'You won’t play a word this time.', '⏭️ Skip', '✖️ Keep playing', 'blue'))) return;
  recall();
  const next = W.pass(G.state, me());
  if (!(await commit(next, `${G.state.players[me()].name} passed`))) { render(); return; }
  clearPlan(); syncRack(true); render(); afterMove();
}
async function doSwap(letters) {
  recall();
  let next;
  try { next = W.swap(G.state, me(), letters); } catch (e) { toast(e.message); return; }
  if (!(await commit(next, `${G.state.players[me()].name} swapped ${letters.length} tile${letters.length > 1 ? 's' : ''}`))) { render(); return; }
  clearPlan(); syncRack(true); render(); toast('🔁 New tiles!'); afterMove();
}
async function doResign() {
  if (!(await ask('🏳️ Give up this game?', G.mode === 'online' ? 'The game ends for you, and the others win if only one is left.' : 'This game will end.', '🏳️ Give up', '✖️ Keep playing', 'red'))) return;
  recall();
  const next = W.resign(G.state, me());
  if (!(await commit(next, `${G.state.players[me()].name} gave up`))) { render(); return; }
  clearPlan(); syncRack(true); render(); afterMove();
}
function afterMove() {
  if (G.state.over) { showOver(); return; }
  if (G.mode === 'solo') runBots();
}


// ───────── 🎓 learn to play
// A short coached game against Sunny with tiles picked ahead of time: you play CAT on the ⭐ square, Sunny adds
// ANT down from your A, then you make CATS. The coach (pinochle/js/coach.js) rings each tile and square; only
// that move is allowed. Nothing is saved or reported.
const coach = new window.JGCoach({ name: LABEL, avoid: '#rack, .actions', onExit: () => endLesson() });
const LESSON_BOT = [{ i: 71, ch: 'N' }, { i: 82, ch: 'T' }];   // Sunny: ANT, down from your A
const LESSON_MOVES = [[['C', 59], ['A', 60], ['T', 61]], [['S', 62]]];
let lessonIntro = 0;
const LINTRO = [
  { title: '🌻 Welcome to Word Garden!', body: '<p>Take turns making words on the board with your letter tiles, like a crossword.</p><p>Every new word must <b>join</b> the words already there. The first word goes on the ⭐ square in the middle.</p>' },
  { title: '⭐ Points', body: '<p>Each tile shows its points in the corner. Hard letters are worth more!</p><p>Colorful squares give bonus points: <b>2L</b>/<b>3L</b> double or triple a letter, <b>2W</b>/<b>3W</b> double or triple the whole word.</p><p>Let’s play a little game with <b>Sunny</b> 🌞.</p>' },
];
async function startLesson() {
  stopWatching();
  const state = W.newGame({ layout: 'small', words: 'everyday', players: [{ id: null, name: account.user?.name || 'You' }, { id: 'bot1', name: 'Sunny', bot: 'easy' }] });
  // Tiles picked for the lesson: your rack makes CAT, then CATS; Sunny’s makes ANT.
  const take = (letters) => { let bag = state.bag; for (const ch of letters) bag = bag.replace(ch, ''); state.bag = bag; };
  state.bag += state.racks.join('');
  state.racks = ['CATSERO', 'NTDIELA'];
  take(state.racks.join(''));
  lessonIntro = 0;
  G = { mode: 'solo', state, me: 0, lesson: true };
  rack = []; placed = []; sel = null; hintTiles.clear();
  syncRack(true);
  rack.sort((a, b) => 'CATSERO'.indexOf(a.ch) - 'CATSERO'.indexOf(b.ch));
  lastTiles = new Set();
  screen = 'play'; zoom = false;
  render();
  try { await wordList(state.words); } catch (e) { toast('😕 ' + e.message); }
  render();
}
function endLesson(then) {
  if (!G?.lesson) return;
  coach.close();
  G = null;
  if (then === 'again') { startLesson(); return; }
  toMenu();
  if (then === 'solo') { screen = 'solo'; render(); }
}
// The move the lesson wants now: my moves so far (0 or 1), then the tiles still to place.
function lessonWant() {
  const mine = G.state.moves.filter((m) => m.p === 0).length;
  const plan = LESSON_MOVES[mine];
  if (!plan) return null;
  return { mine, todo: plan.filter(([ch, i]) => !placed.some((p) => p.i === i && p.base === ch)) };
}
function lessonOK(ch, i) {
  const w = lessonWant();
  return !!w && w.todo.some(([c, j]) => c === ch && j === i);
}
function lessonTip() {
  const s = G.state;
  if (lessonIntro < LINTRO.length) return { ...LINTRO[lessonIntro], step: `${lessonIntro + 1}/${LINTRO.length}`, next: () => { lessonIntro++; render(); }, back: lessonIntro ? () => { lessonIntro--; render(); } : null };
  const end = { title: '🎉 That’s Word Garden!', where: 'top',
    body: '<p>Keep taking turns until the tiles run out. Use all 7 tiles in one go for a 🌈 <b>Full Bloom</b>: +35!</p><p>Stuck? Tap 💡 for a hint, or ⋯ to swap tiles. Most points wins!</p>',
    buttons: [['▶️ Play for real', () => endLesson('solo')], ['🔁 Practice again', () => endLesson('again')]] };
  if (s.over) return end;
  if (!myTurn()) return { title: '🌞 Sunny’s turn', body: '<p>Sunny is making a word that joins yours…</p>' };
  const w = lessonWant();
  if (!w) return end;
  if (!dict()) return { title: '⏳ Loading words…', body: '' };
  if (!w.todo.length) return { title: '▶️ Play it!', point: '[data-a="play"]', body: `<p>The green line shows your word and its points. Tap <b>▶️ Play</b>.</p>` };
  const [ch, i] = w.todo[0];
  const word = w.mine === 0 ? 'CAT' : 'CATS';
  const intro = w.mine === 0 ? `<p>Let’s spell <b>CAT</b> across the ⭐ square.</p>` : '<p>Sunny played <b>ANT</b> down from your A. Now add one tile to make <b>CATS</b>!</p>';
  const t = rack.find((r) => r.ch === ch);
  if (sel === null || rack.find((r) => r.id === sel)?.ch !== ch) return { title: `👆 Tap the ${ch}`, point: t ? `.rack [data-rid="${t.id}"]` : '#rack', body: `${intro}<p>Tap the <b>${ch}</b> tile in your rack.</p>` };
  return { title: `🌱 Put the ${ch} here`, point: `.sq[data-i="${i}"]`, body: `<p>Now tap the ringed square to put your <b>${ch}</b> there${word === 'CAT' && ch === 'A' ? ' (the ⭐)' : ''}.</p><p>✋ You can also drag tiles.</p>` };
}

// The computer players take their turns, one after another.
async function runBots() {
  if (G?.mode !== 'solo' || runBots.on) return;
  runBots.on = true;
  try {
    while (G?.mode === 'solo' && !G.state.over && G.state.players[G.state.turn].bot) {
      render();
      await sleep(900);
      // In Everyday games the computers stick to the simplest words.
      const botWords = G.state.words === 'everyday' ? 'common' : G.state.words;
      await Promise.all([wordList(G.state.words), wordList(botWords)]);
      if (G?.mode !== 'solo') return;
      const s = G.state, p = s.turn, T = trieFor(botWords);
      const mv = G.lesson && s.moves.length === 1 ? { kind: 'play', placed: LESSON_BOT } : W.botMove(s, p, T, s.players[p].bot);
      let next;
      if (mv.kind === 'play') next = W.play(s, p, mv.placed, dict());
      else if (mv.kind === 'swap') next = W.swap(s, p, mv.letters);
      else next = W.pass(s, p);
      await commit(next);
      const m = next.moves.at(-1);
      if (m.kind === 'play') { lastTiles = lastMoveTiles(next); m.tiles.forEach((t) => newTiles.add(t[0])); }
      syncRack();
      toast(`${BOTS.find((b) => b.name === s.players[p].name)?.face || '🤖'} ${moveText(m)}`, 2600);
      render();
      await sleep(600);
    }
    if (G?.state.over) showOver();
  } catch (e) {
    toast('😕 ' + e.message);
  } finally { runBots.on = false; }
}

async function doHint() {
  if (!myTurn() || busy) return;
  const s = G.state;
  if (s.hints && s.hints[me()] <= 0) { toast('No hints left in this game.'); return; }
  recall();
  render();
  toast('💡 Looking for a good word…', 1500);
  await sleep(50);
  await wordList(s.words);
  const moves = W.findMoves(s, s.racks[me()], trieFor(s.words));
  if (!moves.length) { toast('No word fits right now. Try swapping some tiles (⋯ More).', 3500); return; }
  // a good move, not always the very best one
  const pick = moves[Math.min(moves.length - 1, Math.floor(Math.random() * Math.min(3, moves.length)))];
  for (const x of pick.placed) {
    const base = x.ch >= 'a' ? '?' : x.ch;
    const t = rack.find((r) => r.ch === base);
    if (!t) continue;
    rack = rack.filter((r) => r !== t);
    placed.push({ id: t.id, base, ch: x.ch, i: x.i });
    hintTiles.add(t.id);
  }
  if (s.hints) s.hints[me()]--;
  if (G.mode === 'solo') store(SOLO_KEY, s); else savePlan();
  render();
  toast(`💡 Try ${pick.words[0]} for ${pick.score}!`, 3000);
}

function placeTile(id, i) {
  const t = rack.find((r) => r.id === id);
  if (G?.lesson && t && !lessonOK(t.ch, i)) { toast('In practice, follow the 👆', 1500); return; }
  if (!t || G.state.board[i] !== '.' || placed.some((p) => p.i === i)) return;
  const put = (ch) => {
    rack = rack.filter((r) => r !== t);
    placed.push({ id: t.id, base: t.ch, ch, i });
    sel = null; savePlan(); render();
  };
  if (t.ch === '?') pickBlank(put); else put(t.ch);
}
function moveTile(id, i) {
  const p = placed.find((x) => x.id === id);
  if (G?.lesson && p && !lessonOK(p.base, i)) { toast('In practice, follow the 👆', 1500); render(); return; }
  if (!p || G.state.board[i] !== '.' || placed.some((x) => x.i === i)) return;
  p.i = i; hintTiles.delete(id); savePlan(); render();
}
function unplace(id, at = rack.length) {
  const p = placed.find((x) => x.id === id);
  if (!p) return;
  placed = placed.filter((x) => x !== p);
  rack.splice(at, 0, { id: p.id, ch: p.base });
  hintTiles.delete(id);
  savePlan(); if (at < rack.length - 1) saveOrder();
  render();
}
// Put a tile somewhere else in my rack: at is its place among the other tiles.
function moveInRack(id, at) {
  const k = rack.findIndex((r) => r.id === id);
  if (k < 0) return;
  rack.splice(at, 0, ...rack.splice(k, 1));
  saveOrder(); render();
}
function pickBlank(done) {
  overlay(`<h2>🌈 Which letter?</h2><p style="text-align:center">The blank tile can be any letter. It’s worth 0 points.</p>
    <div class="letters">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `<button class="tile" data-ov="${c}">${c}</button>`).join('')}</div>
    <button class="btn big gray" data-ov="">✖️ Cancel</button>`, (v) => { if (v) done(v.toLowerCase()); });
}

// ───────── overlays
function showMore() {
  const s = G.state, mine = myTurn();
  const canSwap = mine && s.bag.length >= W.RACK;
  overlay(`<h2>⋯ More</h2><div style="display:grid;gap:10px">
    <button class="btn big blue" data-ov="swap" ${canSwap ? '' : 'disabled'}>🔁 Swap tiles${s.bag.length < W.RACK ? ' <small>(bag too empty)</small>' : ''}</button>
    <button class="btn big blue" data-ov="pass" ${mine ? '' : 'disabled'}>⏭️ Skip my turn</button>
    <button class="btn big gray" data-ov="zoom">🔍 ${zoom ? 'Smaller garden' : 'Bigger garden'}</button>
    <button class="btn big gray" data-ov="moves">📜 Moves so far</button>
    <button class="btn big red" data-ov="resign">🏳️ Give up</button>
    <button class="btn big gray" data-ov="">✖️ Close</button></div>`, (v) => {
    if (v === 'swap') showSwap();
    else if (v === 'pass') doPass();
    else if (v === 'zoom') { zoom = !zoom; render(); }
    else if (v === 'moves') showMoves();
    else if (v === 'resign') doResign();
  });
}
function showSwap() {
  recall(); render();
  const letters = [...G.state.racks[me()]];
  const on = new Set();
  const draw = () => overlay(`<h2>🔁 Swap tiles</h2><p style="text-align:center">Pick the tiles to put back in the bag. You get new ones, but you don’t play a word this turn.</p>
    <div class="letters">${letters.map((c, k) => `<button class="tile${c === '?' ? ' blank' : ''}${on.has(k) ? ' on' : ''}" data-ov="t${k}">${c === '?' ? '?' : c}</button>`).join('')}</div>
    <div class="row"><button class="btn gray" data-ov="">✖️ Cancel</button><button class="btn green" data-ov="go" ${on.size ? '' : 'disabled'}>🔁 Swap ${on.size || ''}</button></div>`, (v) => {
    if (v && v[0] === 't') { const k = +v.slice(1); if (on.has(k)) on.delete(k); else on.add(k); draw(); } else if (v === 'go') doSwap([...on].map((k) => letters[k]).join(''));
  });
  draw();
}
function showMoves() {
  const s = G.state;
  const rows = [...s.moves].reverse().map((m) => `<div><span>${m.kind === 'play' ? '🌱' : m.kind === 'swap' ? '🔁' : m.kind === 'pass' ? '⏭️' : '🏳️'}</span>
    <b>${esc(nameOf(m.p))}: ${m.kind === 'play' ? esc(m.words.join(', ')) : esc(moveText(m).replace(/^\S+ /, ''))}</b>${m.kind === 'play' ? `<span>+${m.pts}</span>` : ''}</div>`).join('');
  overlay(`<h2>📜 Moves so far</h2><div class="moves">${rows || '<p class="soft" style="text-align:center">No moves yet.</p>'}</div>
    <div style="height:12px"></div><button class="btn big gray" data-ov="">👍 OK</button>`);
}
function showWordsInfo() {
  overlay(`<h2>Which words count?</h2>
    <p><b>${W.WORD_LISTS.everyday.label}</b>: words people really know (about 61,000), like CAT, JUMP and GARDEN, and handy ones for tricky letters like ZIT, AQUA and AXE. Best for most games.</p>
    <p><b>${W.WORD_LISTS.all.label}</b>: every word in a big word list (about 168,000), even odd ones most people never use, like QI, ZA, XU and AA. Best for word-game fans.</p>
    <p class="soft" style="font-size:15px">Whoever starts the game picks, and it stays the same for the whole game. 💡 Hints use the list you picked. With Everyday words, the computer sticks to the simplest ones.</p>
    <button class="btn big gray" data-ov="">👍 Got it</button>`);
}
function showHelp() {
  const sq = (b, t) => `<div class="sq b${b}" style="--cell:38px">${t}</div>`;
  overlay(`<h2>🌻 How to play</h2><div class="rules">
    <p>🌱 You have <b>7 letter tiles</b>. On your turn, put tiles in the garden <b>in one straight line</b> to make a word. It must cross or touch a word that’s already there. The first word covers the ⭐.</p>
    <p>🔢 Each letter has points (the little number). Rare letters like Q and Z are worth more. Every new word you make counts, even the little ones that cross.</p>
    <div class="legend"><div>${sq(1, '2L')} letter ×2</div><div>${sq(2, '3L')} letter ×3</div><div>${sq(3, '2W')} word ×2</div><div>${sq(4, '3W')} word ×3</div></div>
    <p>🌈 Use all 7 tiles at once for a <b>Full Bloom</b>: +${W.BINGO} points!</p>
    <p>⬜ The blank tile can be any letter, but it’s worth 0.</p>
    <p>👆 Tap a tile, then a square (or drag it). Tap a tile in the garden to take it back. The ▶️ button shows your points before you play.</p>
    <p>↔️ Drag a tile along your rack to put your letters in any order, or tap 🔀 to mix them.</p>
    <p>🔁 Stuck? Swap tiles or skip your turn in ⋯ More. 💡 shows a good word.</p>
    <p>📌 <b>Online:</b> spot a good word while you wait? Lay your tiles out on the board and they stay there for your turn (on this device). If it still fits, just tap ▶️ Play. Nobody else sees it.</p>
    <p>🏁 When the bag is empty and someone uses their last tile, the game ends. Tiles still in your rack are taken off your score. Most points wins!</p>
    <p>👨‍👩‍👧 <b>Online:</b> make your move, and the others make theirs whenever they can. The home page shows games waiting on you.</p></div>
    <button class="btn big green" data-ov="">👍 Let’s play!</button>`);
}
function showOver() {
  const s = G.state;
  const key = (G.mode === 'online' ? G.row.id : s.id);
  const seen = load(SEEN_KEY, []);
  if (seen.includes(key) && !showOver.force) return;
  showOver.force = false;
  if (!seen.includes(key)) store(SEEN_KEY, [...seen, key].slice(-60));
  if (G.mode === 'solo') report();
  const won = s.over.winners.includes(me());
  if (won) petals(50);
  const order = s.players.map((_, k) => k).sort((a, b) => s.scores[b] - s.scores[a]);
  const stats = s.stats || W.gameStats(s);
  overlay(`<h2>${won ? '🏆 You won!' : '🏁 Game over'}</h2><p style="text-align:center">${overText()}</p>
    <div class="final">${order.map((k) => `<div class="${s.over.winners.includes(k) ? 'win' : ''}"><span class="pf" style="width:40px;height:40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:#fff">${playerFace(s.players[k], k)}</span>
      <span><b>${esc(nameOf(k))}</b><br><small>${stats[k].best ? `Best: ${esc(stats[k].best.w)} (${stats[k].best.pts})` : 'No words'}${stats[k].bingos ? ` · 🌈 ${stats[k].bingos}` : ''}</small></span>
      <span class="pts">${s.scores[k]}</span></div>`).join('')}</div>
    ${G.mode === 'online' ? friendButton(G.row.players) : ''}
    <div class="row"><button class="btn gray" data-ov="board">🔍 See the garden</button>${G.mode === 'online' ? '<button class="btn gray" data-ov="hide">🗑️ Remove</button>' : ''}<button class="btn green" data-ov="again">🔁 Play again</button></div>`, (v) => {
    if (v === 'again') again();
    else if (v === 'hide') { hideGame(G.row.id).catch(() => {}); toMenu(); }
  });
}

// Solo games with a signed-in player go in the family stats.
async function report() {
  const s = G.state;
  if (!account.user || !sb || s.players[0].id !== account.user.id) return;
  const done = load(REPORTED_KEY, []);
  if (done.includes(s.id)) return;
  try {
    const { error } = await sb.rpc('word_garden_report_game', { g: { id: 'solo-' + s.id, startedAt: new Date(s.startedAt).toISOString(), state: s } });
    if (!error) store(REPORTED_KEY, [...done, s.id].slice(-60));
  } catch (e) { /* stats not set up yet */ }
}

// ───────── starting games
function startSolo() {
  store(SETUP_KEY, setup);
  const meP = { id: account.user?.id || 'me', name: account.user?.name || 'You' };
  const bots = BOTS.slice(0, setup.bots).map((b) => ({ id: 'bot-' + b.name.toLowerCase(), name: b.name, bot: setup.level }));
  const state = W.newGame({ layout: setup.layout, words: setup.words, players: [meP, ...bots] });
  store(SOLO_KEY, state);
  usageStart();
  openSolo(state);
}
async function startOnline() {
  if (busy || !online.pick.length) return;
  store(SETUP_KEY, setup);
  busy = true; online.error = ''; render();
  try {
    await wordList(setup.words).catch(() => {});
    const ppl = [{ id: account.user.id, name: account.user.name }, ...online.pick.map((id) => online.people.find((p) => p.id === id))];
    const state = W.newGame({ layout: setup.layout, words: setup.words, players: ppl, hints: ONLINE_HINTS });
    const row = await createGame({ game: GAME, label: LABEL, players: ppl.map((p) => p.id), turn: account.user.id, state,
      summary: `${account.user.name} started a game` });
    usageStart();
    busy = false;
    online.pick = [];
    await openOnline(row.id);
  } catch (e) {
    busy = false;
    online.error = e.missing ? 'Online games aren’t switched on yet. A grown-up needs to set them up.' : e.message;
    render();
  }
}
function again() {
  if (G.mode === 'solo') {
    const s = G.state;
    setup = { ...setup, layout: s.layout, words: s.words };
    const state = W.newGame({ layout: s.layout, words: s.words, players: s.players.map(({ id, name, bot }) => ({ id, name, bot })) });
    store(SOLO_KEY, state); usageStart(); openSolo(state);
  } else {
    setup = { ...setup, layout: G.state.layout, words: G.state.words };
    online.pick = G.state.players.map((p) => p.id).filter((id) => id !== account.user?.id);
    toNew();
  }
}

async function refreshList() {
  if (!account.user) { online.games = null; return; }
  try {
    online.games = await listGames(GAME); online.error = '';
    // 📌 a finished game's saved plan is no use any more
    for (const g of online.games) if (g.status !== 'active') try { localStorage.removeItem(PLAN_KEY + account.user.id + '.' + g.id); } catch (e) { /* private mode */ }
    wantAvatars([...new Set(online.games.flatMap((g) => g.players.map((p) => p.id)))]);
    setBadge(online.games.filter((g) => g.status === 'active' && g.turn === account.user.id).length);
  } catch (e) { online.games = []; online.error = e.missing ? 'Online games aren’t switched on yet. A grown-up needs to set them up.' : e.message; }
  if (screen === 'menu') render();
}
function toMenu() {
  stopWatching();
  screen = 'menu'; G = null; busy = false;
  history.replaceState(null, '', location.pathname);
  render();
  refreshList();
  notifications.status().then((st) => { pushState = st; if (screen === 'menu') render(); });
  stopWatch = watchGames(() => { if (screen === 'menu') refreshList(); });
}
async function toNew() {
  stopWatching();
  screen = 'new'; G = null; online.error = '';
  render();
  try { online.people = await friendPeople(); wantAvatars(online.people.map((p) => p.id)); } catch (e) { online.people = []; online.error = e.message; }
  online.pick = online.pick.filter((id) => online.people.some((p) => p.id === id));
  if (screen === 'new') render();
}

// ───────── taps
async function act(a, v, el) {
  switch (a) {
    case 'menu':
      if (G?.lesson) { coach.exit(); return; }
      if (screen === 'play' && G?.mode === 'solo' && !G.state.over) toast('💾 Saved! Tap Keep playing to come back.');
      toMenu(); return;
    case 'help': showHelp(); return;
    case 'moves': showMoves(); return;
    case 'wordsInfo': showWordsInfo(); return;
    case 'soloSetup': screen = 'solo'; render(); return;
    case 'learn': startLesson(); return;
    case 'resume': { const s = load(SOLO_KEY, null); if (s) openSolo(s); return; }
    case 'startSolo': startSolo(); return;
    case 'newOnline': toNew(); return;
    // 👥 Friends (pinochle/js/friends.js); the list of people to pick comes back with any new friends after it closes
    case 'friends': import('../pinochle/js/friends.js').then((m) => m.openFriends(() => { if (screen === 'new') toNew(); })).catch(() => {}); return;
    case 'startOnline': startOnline(); return;
    case 'limit': setLimit(+v); render(); return;
    case 'open': openOnline(v); return;
    case 'set': setup[el.dataset.k] = el.dataset.k === 'bots' ? +v : v; render(); return;
    case 'pick': {
      if (online.pick.includes(v)) online.pick = online.pick.filter((x) => x !== v);
      else if (online.pick.length < 3) online.pick.push(v); else toast('Up to 3 players (4 with you).');
      render(); return;
    }
    case 'recall': recall(); savePlan(); render(); return;
    case 'shuffle': W.shuffle(rack); saveOrder(); render(); return;
    case 'play': doPlay(); return;
    case 'hint': doHint(); return;
    case 'more': showMore(); return;
    case 'again': again(); return;
    case 'pushOn':
      try { pushState = await notifications.enable('turn'); toast('🔔 You’ll get a buzz when it’s your move!'); } catch (e) { toast('😕 ' + e.message, 4000); pushState = await notifications.status(); }
      render(); return;
    case 'pushOff': pushState = await notifications.disable(); render(); return;
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'signOut': await signOut(); online.games = null; pushState = 'off'; render(); return;
    case 'showSignIn': form.showSignIn = true; render(); return;
    case 'hideSignIn': form.showSignIn = false; form.msg = ''; render(); return;
    case 'signIn':
      form.msg = v === '1' ? 'Making your account…' : 'Signing in…'; render();
      try {
        await signIn(form.signName, form.pin, v === '1');
        form.pin = ''; form.showSignIn = false; form.msg = '';
        toast(`Hi ${account.user.name}! 🌻`);
        wantAvatars([account.user.id]);
        toMenu();
      } catch (e) { form.msg = e.message; render(); }
      return;
  }
}

let dragged = false;
document.addEventListener('click', (e) => {
  if (dragged) { dragged = false; return; }
  const ovb = e.target.closest('[data-ov]');
  if (ovb && $('#ov').contains(ovb)) { if (!ovb.disabled) closeOverlay(ovb.dataset.ov); return; }
  if (e.target === $('#ov')) { closeOverlay(''); return; }
  const b = e.target.closest('[data-a]');
  if (b) { if (!b.disabled) act(b.dataset.a, b.dataset.v, b); return; }
  if (screen !== 'play' || !G) return;
  const rt = e.target.closest('.rack [data-rid]');
  if (rt) { const id = +rt.dataset.rid; sel = sel === id ? null : id; render(); return; }
  const pt = e.target.closest('[data-pid]');
  if (pt) { if (!busy) unplace(+pt.dataset.pid); return; }
  const sq = e.target.closest('.sq[data-i]');
  if (sq && canPlace()) {
    const i = +sq.dataset.i;
    if (sel !== null) placeTile(sel, i);
    else if (G.state.board[i] === '.' && rack.length) { toast('Tap a tile first, then the square.', 1500); }
  }
});
document.addEventListener('input', (e) => { const f = e.target.dataset?.f; if (f) form[f] = e.target.value; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.f) act('signIn', '0');
  if (screen === 'play' && canPlace() && !e.target.dataset?.f && !$('#ov').classList.contains('on')) {
    // on a computer: Enter plays the word, Backspace takes the last tile back
    if (e.key === 'Enter' && myTurn()) doPlay();
    if (e.key === 'Backspace' && placed.length) unplace(placed.at(-1).id);
  }
});

// Dragging tiles: from the rack to a square, from one square to another, back to the rack, or along the rack to change the
// order (any time, also while someone else is moving).
const canSort = () => G && !G.state.over;
// Where in the rack a tile held at x, y would go (its place among the other tiles), or -1 when it isn't over the rack.
function rackPlace(x, y, id) {
  const r = $('#rack')?.getBoundingClientRect();
  if (!r || x < r.left - 20 || x > r.right + 20 || y < r.top - 14 || y > r.bottom + 30) return -1;
  return [...document.querySelectorAll('.rack [data-rid]')].filter((t) => +t.dataset.rid !== id)
    .map((t) => t.getBoundingClientRect()).sort((a, b) => a.left - b.left).filter((b) => b.left + b.width / 2 < x).length;
}
// Show the space it would go in. Only the look changes (CSS order): moving the touched tile in the page would end the drag.
function showPlace(at) {
  const rk = $('#rack'); if (!rk) return;
  const mine = rk.querySelector(`[data-rid="${drag.id}"]`), hole = mine || rk.querySelector('.gap');
  mine?.classList.add('lift');
  [...rk.children].filter((c) => c !== hole).forEach((c, i) => { c.style.order = at < 0 ? '' : i * 2 + 1; });
  if (hole) hole.style.order = at < 0 ? '' : at * 2;
}
let drag = null;
document.addEventListener('pointerdown', (e) => {
  if (screen !== 'play') return;
  const t = e.target.closest('.rack [data-rid], .sq [data-pid]');
  if (!t || !(canPlace() || (t.dataset.rid && canSort()))) return;
  drag = { id: +(t.dataset.rid || t.dataset.pid), from: t.dataset.rid ? 'rack' : 'board', x: e.clientX, y: e.clientY, el: null, over: null, text: t.firstChild?.textContent || '' };
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.el) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    const ch = drag.from === 'rack' ? rack.find((r) => r.id === drag.id)?.ch : placed.find((p) => p.id === drag.id)?.ch;
    if (!ch) { drag = null; return; }
    drag.el = document.createElement('div');
    drag.el.id = 'drag'; drag.el.className = 'tile' + (ch === '?' || ch >= 'a' ? ' blank' : '');
    drag.el.textContent = ch === '?' ? '' : ch.toUpperCase();
    document.body.appendChild(drag.el);
  }
  drag.el.style.left = e.clientX + 'px'; drag.el.style.top = e.clientY + 'px';
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq[data-i]');
  if (drag.over && drag.over !== under) drag.over.classList.remove('drop');
  drag.over = under && canPlace() && G.state.board[+under.dataset.i] === '.' ? under : null;
  if (drag.over) drag.over.classList.add('drop');
  showPlace(drag.over ? -1 : rackPlace(e.clientX, e.clientY, drag.id));
});
function endDrag(e) {
  if (!drag) return;
  const d = drag;
  if (!d.el) { drag = null; return; }
  const at = d.over ? -1 : rackPlace(e.clientX, e.clientY, d.id);
  showPlace(-1); $('.rack .lift')?.classList.remove('lift'); drag = null;
  dragged = true; setTimeout(() => { dragged = false; }, 50);
  d.el.remove();
  if (d.over) d.over.classList.remove('drop');
  const sq = d.over;
  if (sq) { const i = +sq.dataset.i; if (d.from === 'rack') placeTile(d.id, i); else moveTile(d.id, i); }
  else if (at >= 0 && d.from === 'rack') moveInRack(d.id, at);
  else if (at >= 0 && canPlace()) unplace(d.id, at);
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', (e) => { if (drag?.el) { drag.el.remove(); drag.over?.classList.remove('drop'); showPlace(-1); $('.rack .lift')?.classList.remove('lift'); } drag = null; });

// ───────── start
onAvatars(() => { if (screen !== 'play' || !drag) render(); });
const params = new URLSearchParams(location.search);
if (account.user) wantAvatars([account.user.id]);
render();
verify().catch(() => {}).then(() => {
  const g = params.get('g'), w = params.get('with') || params.get('challenge');   // ?challenge= from the ⚔️ Challenges page
  if (g && account.user) openOnline(g);
  // ?with=<id> (a friend's 👤 profile, "Play with"): start a new game with that friend already picked
  else if (w && account.user && /^[0-9a-f-]{36}$/i.test(w)) { online.pick = [w]; history.replaceState(null, '', location.pathname); toNew(); }
  else toMenu();
});
