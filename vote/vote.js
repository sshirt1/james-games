// 🗳️ Vote together: one person starts a vote room and shares its link or code (vote/?join=<code>). Everyone who joins
// taps the live online game they want; the host taps 🏁 Count the votes. The game with the most votes wins (a tie is
// settled with a dice roll), one of the people who voted for it is picked to host it, and everyone goes into that
// game's room together: the new host's device opens it with a fresh code (groups.js hostRoomFor(), read by the game's
// roomToOpen()), and the others follow a ?join= link, which keeps trying until the room is open (joinFromLink()).
//
// The room is a normal shared room (rooms.js), so the home page's 🔑 Join with a code finds it too. Nothing is saved.
import { account } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars } from '../pinochle/js/avatar.js';
import { NIGHT_GAMES, SITE, hostRoomFor, enterRoom, copyText, shareLink } from '../pinochle/js/groups.js';
import { inviteButton, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { NetHost, NetClient, createPeer, randomCode, hostPeerId } from './net.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAME_KEY = 'vote.name';
const FITS = window.JG_FITS || {};
const fitOf = (g) => FITS[{ 'dogdoku-race': 'dogdoku', 'cryptograms-race': 'cryptograms', 'calc-quest-race': 'calc-quest', 'bonus-round-race': 'bonus-round' }[g] || g]?.on || [2, 8];
const GAME = Object.fromEntries(NIGHT_GAMES.map(([folder, label]) => [folder, { folder, emoji: label.split(' ')[0], name: label.split(' ').slice(1).join(' ') }]));
const GO_SECS = 5;   // the winner shows this long before everyone goes

const NET = { mode: 'off', msg: '', code: '', host: null, client: null };
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '' };
let V = null;        // what everyone sees: { me, people: [{ seat, name, userId, vote }], result }
let showAll = false, goTimer = 0, goAt = 0, leaving = false;

const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const remember = () => { if (form.name.trim()) try { localStorage.setItem(NAME_KEY, form.name.trim()); } catch (e) { /* */ } };
const crumb = (t) => { try { window.jgErr?.crumb(t); } catch (e) { /* */ } };

// ---------------------------------------------------------------- host: the room and the count
const H = { people: [], next: 1, result: null };
function hostView(seat) { return { t: 'state', me: seat, code: NET.code, people: H.people.map(({ seat: s, name, userId, vote }) => ({ seat: s, name, userId, vote })), result: H.result }; }
function pump() {
  NET.host?.broadcast((seat) => hostView(seat));
  V = hostView(0);
  render();
}
async function hostVote() {
  remember();
  if (!myName()) { NET.msg = 'Type your name first.'; render(); return; }
  NET.mode = 'opening'; NET.msg = ''; render();
  let peer = null, code = '';
  try {
    for (let i = 0; i < 4 && !peer; i++) {
      code = randomCode();
      try { peer = await createPeer(hostPeerId(code)); } catch (e) { if (e.type !== 'unavailable-id' || i === 3) throw e; }
    }
  } catch (e) { NET.mode = 'off'; NET.msg = e.message || 'Couldn’t open a vote room. Try again.'; render(); return; }
  NET.code = code;
  H.people = [{ seat: 0, name: myName(), userId: account.user?.id || null, vote: null }];
  H.result = null;
  NET.host = new NetHost(peer, code, {
    onJoin(conn, msg) {
      const name = String(msg.name || '').trim().slice(0, 16) || 'Player';
      if (H.people.length >= 60) return { error: 'This vote room is full.' };
      const seat = H.next++;
      H.people.push({ seat, name, userId: typeof msg.userId === 'string' ? msg.userId : null, vote: null });
      setTimeout(pump, 0);
      return { seat };
    },
    onMessage(seat, msg) {
      const p = H.people.find((x) => x.seat === seat);
      if (!p || H.result) return;
      if (msg.t === 'vote') { p.vote = GAME[msg.g] ? msg.g : null; pump(); }
    },
    onLeave(seat) { H.people = H.people.filter((x) => x.seat !== seat); pump(); },
  });
  NET.mode = 'host';
  history.replaceState(null, '', `?host=${code}`);
  crumb(`vote room ${code}`);
  pump();
}
function myVote(g) {
  if (NET.mode === 'host') { const me = H.people[0]; if (!H.result) { me.vote = me.vote === g ? null : g; pump(); } return; }
  if (NET.mode !== 'client' || V?.result) return;
  const now = V.people.find((p) => p.seat === V.me);
  const next = now?.vote === g ? null : g;
  if (now) now.vote = next;   // shows at once; the host's next update confirms it
  NET.client.send({ t: 'vote', g: next });
  render();
}
function countVotes() {
  if (NET.mode !== 'host' || H.result) return;
  const tally = {};
  for (const p of H.people) if (p.vote) tally[p.vote] = (tally[p.vote] || 0) + 1;
  const top = Math.max(0, ...Object.values(tally));
  if (!top) return;
  const tied = Object.keys(tally).filter((g) => tally[g] === top);
  const game = tied[Math.floor(Math.random() * tied.length)];
  const fans = H.people.filter((p) => p.vote === game);
  const boss = fans[Math.floor(Math.random() * fans.length)];
  let code = '';
  do code = randomCode(); while (code === NET.code);
  H.result = { game, votes: top, tie: tied.length > 1 ? tied : null, host: boss.seat, hostName: boss.name, code, goAt: Date.now() + GO_SECS * 1000 };
  pump();
}

// ---------------------------------------------------------------- joining
async function joinVote(code) {
  remember();
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!myName()) { NET.msg = 'Type your name first.'; render(); return; }
  if (code.length !== 5) { NET.msg = 'A room code has 5 letters or numbers.'; render(); return; }
  NET.mode = 'joining'; NET.msg = ''; NET.code = form.code = code; render();
  let peer;
  try { peer = await createPeer(); } catch (e) { NET.mode = 'off'; NET.msg = e.message; render(); return; }
  const client = new NetClient(peer, code, {
    name: myName(), userId: account.user?.id || null,
    onMessage(msg) {
      if (msg.t === 'state') { V = msg; NET.mode = 'client'; history.replaceState(null, '', `?join=${code}`); render(); }
      else if (msg.t === 'error') { NET.mode = 'off'; NET.msg = msg.error; render(); }
    },
    onClose() {
      if (leaving || V?.result) return;
      NET.mode = 'lost'; NET.msg = 'Lost the vote room. The host may have closed it.'; render();
    },
  });
  NET.client = client;
  try { await client.connect(); } catch (e) { client.close(); NET.client = null; NET.mode = 'off'; NET.msg = e.message; render(); }
}

// ---------------------------------------------------------------- going to the winning game
function scheduleGo() {
  const r = V?.result;
  if (!r || goTimer) return;
  goAt = Date.now() + Math.max(1500, Math.min(GO_SECS * 1000, (r.goAt || 0) - Date.now()));
  goTimer = setInterval(() => {
    const left = Math.ceil((goAt - Date.now()) / 1000);
    const el = $('count'); if (el) el.textContent = Math.max(0, left);
    if (left <= 0) { clearInterval(goTimer); go(); }
  }, 250);
}
function go() {
  const r = V?.result;
  if (!r || leaving) return;
  leaving = true;
  const me = V.me === r.host;
  // the new host goes first; everyone else waits a moment (and their join keeps trying until the room is open)
  const doIt = () => {
    try { NET.host?.close(); NET.client?.close(); } catch (e) { /* */ }
    if (me) hostRoomFor(r.game, r.code, myName());
    else enterRoom({ game: r.game, code: r.code }, myName());
  };
  if (me) doIt();
  else if (NET.mode === 'host') setTimeout(doIt, 1500);   // keeps the vote room open a moment so everyone gets the result
  else setTimeout(doIt, 2500);
  render();
}

// ---------------------------------------------------------------- drawing
function face(p) { return `<span class="av">${avatarHTML(p.userId, '🙂', '36px')}</span>`; }
function render() {
  const out = $('out');
  if (V && (NET.mode === 'host' || NET.mode === 'client')) { out.innerHTML = V.result ? resultHTML() : roomHTML(); if (V.result) scheduleGo(); return; }
  const busy = NET.mode === 'opening' || NET.mode === 'joining';
  out.innerHTML = `
    ${NET.msg ? `<div class="msg">${esc(NET.msg)}</div>` : ''}
    <div class="card">
      <h2>Can’t decide what to play?</h2>
      <p>Start a vote room and send the link. Everyone taps the game they want, then the game with the most votes starts for everyone.</p>
      ${account.user ? `<p class="big">🙂 ${esc(account.user.name)}</p>` : `<label class="lab" for="nm">Your name</label>
        <input class="in" id="nm" maxlength="16" autocomplete="nickname" value="${esc(form.name)}" placeholder="Name">`}
      <button class="btn go wide" data-a="host" ${busy ? 'disabled' : ''}>${NET.mode === 'opening' ? '⏳ Opening…' : '🗳️ Start a vote room'}</button>
    </div>
    <div class="card">
      <h2>🔑 Join a vote</h2>
      <div class="coderow"><input class="in" id="code" maxlength="5" placeholder="CODE" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(form.code)}">
        <button class="btn" data-a="join" ${busy ? 'disabled' : ''}>${NET.mode === 'joining' ? '⏳' : '▶️ Join'}</button></div>
    </div>
    <a class="btn gray wide" href="../">🏠 All games</a>`;
}
function roomHTML() {
  const host = NET.mode === 'host';
  const people = V.people;
  const n = Math.max(2, people.length);
  const tally = {}, voters = {};
  for (const p of people) if (p.vote) { tally[p.vote] = (tally[p.vote] || 0) + 1; (voters[p.vote] ||= []).push(p.name); }
  const mine = people.find((p) => p.seat === V.me)?.vote || null;
  const fits = (g) => { const [lo, hi] = fitOf(g); return n >= lo && n <= hi; };
  const all = NIGHT_GAMES.map(([f]) => f).sort((a, b) => GAME[a].name.localeCompare(GAME[b].name));
  const shown = all.filter((g) => showAll || fits(g) || tally[g] || g === mine);
  const voted = people.filter((p) => p.vote).length;
  const link = `${SITE}vote/?join=${V.code}`;
  wantAvatars(people.map((p) => p.userId).filter(Boolean));
  return `
    <div class="card">
      <div class="codebig"><span>Room code</span><span class="code">${esc(V.code)}</span></div>
      <div class="btns"><button class="btn yel" data-a="share">📤 Send the link</button><button class="btn gray" data-a="copy">📋 Copy link</button></div>
      ${inviteButton(V.code)}
      <p class="soft" style="text-align:center">${esc(link)}</p>
    </div>
    <div class="card">
      <h2>👥 ${people.length} here · ✅ ${voted} voted</h2>
      <div class="people">${people.map((p) => `<span class="person${p.vote ? ' done' : ''}">${face(p)}${esc(p.name)}${p.seat === 0 ? ' 👑' : ''}${p.vote ? ' ✅' : ''}</span>`).join('')}</div>
      ${host ? `<button class="btn go wide" data-a="count" ${voted ? '' : 'disabled'}>🏁 Count the votes${voted && voted === people.length && people.length > 1 ? ' (everyone voted!)' : ''}</button>`
        : `<p class="soft">👑 ${esc(people.find((p) => p.seat === 0)?.name || 'The host')} counts the votes when everyone is ready.</p>`}
    </div>
    <div class="card">
      <h2>${mine ? `✅ You picked ${GAME[mine].emoji} ${esc(GAME[mine].name)}` : '👆 Tap the game you want'}</h2>
      <p class="soft">${mine ? 'Tap another game to change, or tap it again to take your vote back.' : `One vote each. ${showAll ? 'All the online games.' : `Games for ${n} players.`}`}</p>
      <div class="vgames">${shown.map((g) => `<button class="vg${g === mine ? ' mine' : ''}${fits(g) ? '' : ' off'}" data-a="vote" data-v="${g}">
        <img src="../${g}/thumb.jpg" alt="" loading="lazy">${tally[g] ? `<span class="n">${tally[g]}</span>` : ''}
        <span class="nm">${GAME[g].emoji} ${esc(GAME[g].name)}</span>
        <span class="who">${voters[g] ? esc(voters[g].join(', ')) : fits(g) ? '' : `For ${fitOf(g)[0]}–${fitOf(g)[1]} players`}</span></button>`).join('')}</div>
      <button class="btn gray wide" data-a="all">${showAll ? `⬆️ Only games for ${n} players` : `⬇️ Show all ${all.length} games`}</button>
    </div>
    <button class="btn gray wide" data-a="leave">🚪 Leave</button>`;
}
function resultHTML() {
  const r = V.result, g = GAME[r.game], me = V.me === r.host;
  const left = Math.max(0, Math.ceil(((goAt || r.goAt) - Date.now()) / 1000));
  return `<div class="card win">
      <p class="big">${r.tie ? `🎲 It was a tie between ${r.tie.map((x) => GAME[x].name).join(' and ')}, so the dice picked…` : '🎉 The winner is…'}</p>
      <h2>${g.emoji} ${esc(g.name)}</h2>
      <p>with ${r.votes} vote${r.votes === 1 ? '' : 's'}</p>
      <img src="../${r.game}/thumb.jpg" alt="">
      <p class="big">${me ? '👑 You’re the host! You’ll open the room.' : `👑 ${esc(r.hostName)} is the host.`}</p>
      ${leaving ? '<p class="big">🚀 Going…</p>' : `<p>Going there in</p><div class="count" id="count">${left}</div>`}
      <button class="btn go wide" data-a="go">▶️ Go now</button>
      <p class="soft">Room code for ${esc(g.name)}: <b>${esc(r.code)}</b></p>
    </div>`;
}

// ---------------------------------------------------------------- taps
document.addEventListener('input', (e) => {
  if (e.target.id === 'nm') form.name = e.target.value;
  if (e.target.id === 'code') { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v !== e.target.value) e.target.value = v; form.code = v; }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'code') joinVote(form.code); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'host') hostVote();
  else if (a === 'join') joinVote(form.code);
  else if (a === 'vote') myVote(b.dataset.v);
  else if (a === 'all') { showAll = !showAll; render(); }
  else if (a === 'count') countVotes();
  else if (a === 'go') { clearInterval(goTimer); go(); }
  else if (a === 'copy') { await copyText(`${SITE}vote/?join=${V.code}`); b.textContent = '✅ Copied'; }
  else if (a === 'share') shareLink('🗳️ Vote on a game', `Help pick what we play! Room code ${V.code}`, `${SITE}vote/?join=${V.code}`);
  else if (a === 'leave') {
    if (NET.mode === 'host' && V.people.length > 1 && !confirm('Close the vote room for everyone?')) return;
    leaving = true;
    try { NET.host?.close(); NET.client?.close(); } catch (x) { /* */ }
    location.href = '../';
  }
  else if (a === 'rejoin') { NET.mode = 'off'; joinVote(NET.code); }
});
onAvatars(render);
addEventListener('pagehide', () => { if (!leaving) { try { NET.host?.close(); } catch (e) { /* */ } } });

// ---------------------------------------------------------------- start
const q = new URLSearchParams(location.search);
const linkCode = (q.get('join') || '').toUpperCase();
if (/^[A-Z0-9]{5}$/.test(linkCode)) {
  form.code = linkCode;
  if (myName()) joinFromLink(linkCode, { net: NET, join: joinVote, render });
  else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else render();
