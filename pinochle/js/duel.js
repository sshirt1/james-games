// 📬 Challenges: a take-your-time puzzle duel between two friends, shared by Cryptograms, Calc Quest, Bonus Round, Treat Tray,
// Sudogku and Comet Keys (on top of async.js). Both get the same puzzle. You solve it against the clock, then it goes to your
// friend; when they finish, whoever was quicker wins the round, and they start the next puzzle before it comes back to you.
// 🔁 Since Dec 31, 2026 a challenge is a match that keeps going (match.js): each round is its own saved game with state.match,
// counts in the ⚔️ record by itself, and the next one is made as soon as a round ends. Either player can 🏁 End the match.
// Older challenges (no state.match) are best of o.rounds, played out as before.
//
// The saved game (jg_async_games.state): { v: 1, o: { …the choices, rounds }, sn: [seen, seen], r: [round, …], match: the match, st: who starts }
//   round: { z: the puzzle (small: the game makes it again from this), by: who starts it (0 or 1), s: [when each started], t: [ms, or -1 for gave up] }
// Nobody is shown the other's time before finishing. The clock is the real one: it starts when you tap Start (saved
// straight away) and doesn't stop if you close the page, so nobody can peek, work it out and come back.
//
// A game makes one:
//   const duel = new Duel({ game: 'cryptograms', label: '🔐 Cryptograms',      // its folder, and the name in lists
//     options: [['diff', 'How hard?', { easy: '🐣 Easy', … }, 'easy'], …],      // what the challenger picks
//     puzzle: (o, seen, n, id) => z,   // a new puzzle for these choices. seen: [mine, theirs], whatever seen() gives; n: round number, from 0.
//                                      // It can be a promise (to ask the player something first); null means not now. id: this round's own text, for a seed
//     failed: '🏳️ gave up',            // optional: what a round without a time says
//     seen: () => '…',                 // optional, short text: the puzzles I've had
//     play: (z, { t0, name, round, rounds }) => {},   // show it, with a clock from t0. Then call duel.finish(ms) or duel.finish(-1)
//     stop: () => {},                  // leave the play screen (back to the start screen under the duel's own screens)
//     about: (z) => html,              // optional: the answer, shown once both have finished
//     signIn: (why) => Promise });
//   duel.card()     the start screen's box (put it in a <div data-duel>; it fills itself in again when something changes)
//   duel.open(id)   from a ?g=<id> link       duel.start()  look up my games
import { account } from './account.js';
import { listGames, getGame, createGame, makeMove, friendPeople, hideGame, watchGames, notifications, setBadge, timeLeft, LIMIT, setLimit, makeLink, myLinks, cancelLink, shareLink, linkFor } from './async.js';
import { guestNote } from './guest.js';
import { avatarHTML, wantAvatars, onAvatars } from './avatar.js';
import { challengesHTML, recent, rowRecord, veteran, Rivals, rivalHTML, rivalBox, themLink, limitHTML, linkPickHTML, linkRowsHTML, linkSentHTML, sharedSaid, lateText } from './rivals.js';
import { matchOf, matchRows, inBox, matchNote, matchGo, matchHTML, matchWith, newMatch, nextRound, endMatch, tally, rounds, before, ended, dropped, stoppedText, scoreText, END_ASK } from './match.js';

export const TOP = 24 * 3600 * 1000;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const clock = (ms, failed = '🏳️ gave up') => { if (ms == null) return ''; if (ms < 0) return failed; const s = ms / 1000; return s < 60 ? `${s.toFixed(1)} sec` : s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 3600)} hr ${Math.floor(s / 60) % 60} min`; };
// ⚖️ A head start (o.hs seconds, for the player in seat o.hb): their time counts that much quicker every round, so a
// grown-up and a kid can have a close game. A round given up (-1) stays given up.
export const HEAD_STARTS = { 0: 'None', 15: '15 sec', 30: '30 sec', 60: '60 sec' };
export const headStart = (o) => (o && +o.hs > 0 && (o.hb === 0 || o.hb === 1) ? { s: +o.hs, seat: o.hb } : null);
export function counted(r, j, o) { const t = r.t[j]; if (t == null || t < 0) return t; const h = headStart(o); return h && h.seat === j ? Math.max(0, t - h.s * 1000) : t; }
// Who won a round: 0, 1, -1 for a tie, null while someone hasn't finished. o: the challenge's choices (for a head start).
export function roundWinner(r, o) { const a = counted(r, 0, o), b = counted(r, 1, o); if (a == null || b == null) return null; if (a === b) return -1; if (a < 0) return 1; if (b < 0) return 0; return a < b ? 0 : 1; }
export function score(S) { const s = [0, 0]; for (const r of S.r) { const w = roundWinner(r, S.o); if (w >= 0 && w != null) s[w]++; } return s; }
// A round's place in the game: its first player goes, then the other. Rounds take turns at who starts.
export const starter = (n) => n % 2;
export function newRound(S, z) { S.r.push({ z, by: S.st != null && !S.r.length ? +S.st : starter(S.r.length), s: [null, null], t: [null, null] }); return S; }   // 🔁 a match's round: S.st starts it
// After `me` finished the current round: { turn: whose move it is (0 or 1), done, winners: [0 and/or 1] }
export function afterFinish(S) {
  const r = S.r[S.r.length - 1], open = r.t.findIndex((x) => x == null); if (open >= 0) return { turn: open, done: false };
  const s = score(S), left = S.o.rounds - S.r.length;
  if (!left || Math.abs(s[0] - s[1]) > left) return { turn: null, done: true, winners: s[0] === s[1] ? [0, 1] : [s[0] > s[1] ? 0 : 1] };
  return { turn: starter(S.r.length), done: false };   // whoever starts the next round is the one who has just finished
}
const CSS = `.duel{position:fixed;inset:0;z-index:4;overflow:auto;background:var(--bg);padding:calc(14px + env(safe-area-inset-top)) 14px 40px}.duel .card h2{font-size:28px;line-height:1.1}
.du-row{display:flex;align-items:center;gap:10px;width:100%;min-height:62px;margin-top:8px;padding:6px 12px;border-radius:18px;background:var(--soft);text-align:left;font-weight:600;line-height:1.2}.du-row.me{background:#ffe066;color:#2b2540}.du-row>span:nth-child(2){flex:1;min-width:0;overflow-wrap:anywhere}.du-row small{display:block;font-size:15px;opacity:.85}.du-row b.go{flex:none;font-size:16px}
.du-av{flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:26px}
.du-vs{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;margin:8px 0}.du-vs>div,.du-vs>a{display:grid;justify-items:center;gap:4px;font-weight:700;overflow-wrap:anywhere}.du-vs .du-av{width:70px;height:70px;font-size:42px}.du-vs strong{font-size:44px;line-height:1}
.du-r{display:grid;grid-template-columns:1fr 70px 1fr;gap:6px;align-items:center;min-height:40px;border-top:2px solid var(--soft);font-size:17px}.du-r>span{padding:5px 2px;border-radius:10px}.du-r .won{background:#b2f2bb;color:#123d1c;font-weight:700}
.du-seg{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:6px 0 12px}.du-seg button{min-height:54px;min-width:64px;padding:0 14px;border-radius:16px;background:var(--soft);font-weight:700}.du-seg button[aria-pressed=true]{background:#1a7f4b;color:#fff}
.du-err{background:#ffe3e3;color:#8a1c1c;border-radius:14px;padding:10px}`;

export class Duel {
  constructor(o) {
    this.c = o; this.games = null; this.err = ''; this.row = null; this.view = ''; this.busy = false; this.push = 'off';
    this.pick = null; this.people = null; this.o = Object.fromEntries(o.options.map(([k, , , d]) => [k, d])); this.o.rounds = 5; this.o.hs = 0; this.hw = 'them';
    if (!document.getElementById('duelCss')) { const s = document.createElement('style'); s.id = 'duelCss'; s.textContent = CSS; document.head.append(s); }
    this.el = document.createElement('div'); this.el.className = 'duel'; this.el.hidden = true; document.body.append(this.el);
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-du]'); if (b && !b.disabled) this.tap(b.dataset.du, b.dataset.v); });
    onAvatars(() => this.redraw()); this.rv = new Rivals(o.game, () => this.redraw());   // ⚔️ all-time records against each friend
  }
  get me() { return account.user?.id || null; }
  get PEND() { return `duel.${this.c.game}.pending`; }
  seat(row = this.row) { return row.players.findIndex((p) => p.id === this.me); }
  time(ms) { return clock(ms, this.c.failed); }
  redraw(same = false) { if (same) return; for (const e of document.querySelectorAll('[data-duel]')) e.innerHTML = this.card(); if (!this.el.hidden) this.draw(); }

  // ---- the box on the start screen
  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges with each friend's record, and New challenge
  card() {
    const intro = '<p>Pick a friend. You both get the same puzzle: solve it against the clock, then it’s their turn to beat your time. Every round counts, and the match keeps going as long as you both play!</p>';
    if (!this.me) return `<h3>📬 Challenge a friend</h3>${intro}<button class="wide" data-du="sign">🔑 Sign in to challenge a friend</button>`;
    const L = (this.games || []).filter((g) => g.state?.v === 1), shown = matchRows(L).filter((g) => !matchOf(g) || inBox(g));
    const mine = shown.filter((g) => g.status === 'active' && g.turn === this.me), wait = shown.filter((g) => g.status === 'active' && g.turn !== this.me);
    const items = [...mine, ...wait, ...shown.filter((g) => g.status === 'done' && matchOf(g)), ...recent(shown.filter((g) => !matchOf(g)))].map((g) => {
      const k = this.seat(g), them = g.players[1 - k], s = score(g.state), my = g.status === 'active' && g.turn === this.me, tie = g.winners?.length > 1, won = g.winners?.includes(this.me), sc = `${s[k]}–${s[1 - k]}`;
      if (matchOf(g)) return { id: g.id, them, hot: my, left: timeLeft(g), go: matchGo(g, this.me), rec: rowRecord(this.rv, them), note: matchNote(g, k, this.me) };
      return { id: g.id, them, hot: my, left: timeLeft(g), go: g.status === 'done' ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', rec: rowRecord(this.rv, them),
        note: g.status === 'done' ? `${tie ? '🤝 Tie' : won ? '🏆 You won' : `${esc(them.name)} won`} ${sc}` : `${my ? 'Your turn' : 'Their turn'} · round ${Math.max(1, g.state.r.length)} of ${+g.state.o.rounds} · ${sc}` };
    });
    wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = this.games == null || veteran(this.games, this.rv);
    return `<h3>📬 ${old ? 'Challenges' : 'Challenge a friend'}</h3>${old ? '' : intro}${this.err && this.el.hidden ? `<p class="du-err">${esc(this.err)}</p>` : ''}${challengesHTML(items, { attr: 'du', face: (id) => avatarHTML(id, '🙂') })}${linkRowsHTML(this.links, 'du')}<button class="wide ${mine.length ? '' : 'go'}" data-du="new">📬 New challenge</button>`;
  }
  async start() {
    if (!this.me) { this.redraw(); return; }
    this.retry();
    const pull = async () => { try { [this.games, this.links] = await Promise.all([listGames(this.c.game), myLinks(this.c.game)]); this.err = ''; setBadge(this.games.filter((g) => g.status === 'active' && g.turn === this.me).length); } catch (e) { this.err = e.message; }
      // 🖐️ redraw an open screen only when something changed: every 20 seconds and on each return to the page it checks, and a screen rebuilt under a finger loses the tap
      const key = JSON.stringify([this.games, this.links, this.err]); this.redraw(key === this.pulled); this.pulled = key; };
    this.pull = pull; this.rv.load(); await pull();
    const q = new URLSearchParams(location.search), who = q.get('challenge'); if (who) { history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile
    this.stopList ||= watchGames(() => { if (document.querySelector('[data-duel]')) this.pull(); }, null, { live: false });
  }

  // ---- screens
  show(v) { this.view = v; this.el.hidden = false; this.draw(); this.el.scrollTop = 0; }
  close() { this.stopWatch?.(); this.stopWatch = null; this.row = null; this.view = ''; this.el.hidden = true; if (/[?&]g=/.test(location.search)) history.replaceState(null, '', location.pathname); this.c.stop(); this.pulled = null; this.pull?.(); }
  draw() {
    const err = this.err ? `<p class="du-err" role="alert">${esc(this.err)}</p>` : '';
    const y = this.el.scrollTop; this.el.innerHTML = `<div class="card">${this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${linkSentHTML(this.url, this.said, 'du')}<button class="wide" data-du="close">☰ Back</button>` : this.view === 'game' ? this.gameHTML(err) : `<p>⏳ One moment…</p>${err}<button class="wide" data-du="close">☰ Back</button>`}</div>`; this.el.scrollTop = y;
  }
  newHTML(err) {
    const seg = ([k, label, names]) => `<h3>${label}</h3><div class="du-seg">${Object.entries(names).map(([v, n]) => `<button data-du="set" data-v="${k}:${esc(v)}" aria-pressed="${String(this.o[k]) === v}">${n}</button>`).join('')}</div>`;
    const P = this.people; if (P) wantAvatars(P.map((p) => p.id));
    const cur = this.pick && this.pick !== 'link' ? this.matchWith(this.pick) : null, going = cur?.status === 'active';
    // 🔁 a friend you already have a match with: "🔁 Your match: round 8, you lead 4–3"
    const mline = (p) => { const g = this.matchWith(p.id); if (!g) return ''; const t = tally(g), k = this.seat(g); return `<small class="jgr">🔁 Your match${g.status === 'active' ? '' : ' is resting'}: ${t.n ? esc(scoreText(t, k, p.name)) : 'round 1'}</small>`; };
    return `<h2>📬 New challenge</h2>${err}<h3>Who?</h3>${!P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="du-row ${this.pick === p.id ? 'me' : ''}" data-du="who" data-v="${esc(p.id)}" aria-pressed="${this.pick === p.id}"><span class="du-av">${avatarHTML(p.id, '🙂')}</span><span>${esc(p.name)}${this.rv.ready ? rivalHTML(this.rv.get(p.id), p.name) : ''}${mline(p)}</span><b class="go">${this.pick === p.id ? '✅' : ''}</b></button>`).join('') : '<p>You don’t have any friends here yet. <a href="../#friends">👥 Add one</a> by their username, or send a link.</p>'}${P ? linkPickHTML(this.pick === 'link', 'du') : ''}
      ${P ? `${going ? '<p>You already have a match going with them. It keeps going until one of you ends it.</p>' : `${this.c.options.map(seg).join('')}${this.headHTML()}${cur ? '' : limitHTML(LIMIT, 'du')}`}<button class="wide go" data-du="create" ${this.pick && !this.busy ? '' : 'disabled'}>${this.busy ? '⏳ Setting it up…' : this.pick === 'link' ? '🔗 Make the link' : going ? '▶️ Go to your match' : cur ? '▶️ Play the next round' : '📬 Start the match'}</button>` : ''}<button class="wide" data-du="close">☰ Back</button>`;
  }
  // ⚖️ the head start: how much, and for whom (my friend, or me)
  headHTML() {
    const hs = +this.o.hs || 0, who = this.pick && this.pick !== 'link' ? this.people?.find((p) => p.id === this.pick)?.name : '';
    return `<h3>⚖️ Head start?</h3><p style="margin:0 0 4px;font-size:16px">For a grown-up and a kid: one player’s time counts as that much quicker every round.</p><div class="du-seg">${Object.entries(HEAD_STARTS).map(([v, n]) => `<button data-du="set" data-v="hs:${v}" aria-pressed="${hs === +v}">${n}</button>`).join('')}</div>
      ${hs ? `<div class="du-seg"><button data-du="hw" data-v="them" aria-pressed="${this.hw !== 'me'}">${who ? `For ${esc(who)}` : 'For my friend'}</button><button data-du="hw" data-v="me" aria-pressed="${this.hw === 'me'}">For me</button></div>` : ''}`;
  }
  // "⚖️ Ava gets a 30-second head start each round."
  headLine(S, k, name) { const h = headStart(S.o); return h ? `<p>⚖️ ${h.seat === k ? 'You get' : `${esc(name)} gets`} a ${h.s}-second head start each round.</p>` : ''; }
  matchWith(id) { return matchWith((this.games || []).filter((g) => g.state?.v === 1), id); }
  // 🔁 A round of a match: what happened, the match so far, and what's next
  matchScreen(err) {
    const g = this.row, S = g.state, k = this.seat(), them = g.players[1 - k], n = esc(them.name), done = g.status === 'done', my = !done && g.turn === this.me, r = S.r[0];
    const N = (+matchOf(g).n || 0) + 1, stop = ended(g), L = (this.games || []).filter((x) => x.state?.v === 1); wantAvatars(g.players.map((p) => p.id));
    const later = L.filter((x) => matchOf(x)?.id === matchOf(g).id && +matchOf(x).n > +matchOf(g).n).sort((a, b) => +matchOf(b).n - +matchOf(a).n)[0];
    const plus = (x, j, o) => { const hs = headStart(o); return hs && hs.seat === j && x.t[j] >= 0 ? ` <small>−${hs.s}s</small>` : ''; };
    const result = (x) => { const q = x.state.r[0], w = q && roundWinner(q, x.state.o), i = (+matchOf(x).n || 0) + 1; if (w == null) return x.state.late ? `<p>${lateText(x.state, k, them.name)} Round ${i} went to ${x.winners?.includes(this.me) ? 'you' : n}.</p>` : '';
      return `<p style="font-size:21px"><b>Round ${i}: ${w < 0 ? '🤝 a tie!' : w === k ? '🎉 you won!' : `${n} won`}</b><br>You ${this.time(q.t[k])}${plus(q, k, x.state.o)} · ${n} ${this.time(q.t[1 - k])}${plus(q, 1 - k, x.state.o)}</p>${this.c.about?.(q.z) || ''}`; };
    let head, body = '';
    if (done && dropped(g)) { head = '🏁 Match over'; body = `<p>${stoppedText(g, k, them.name)}</p>`; }
    else if (done) { const w = r ? roundWinner(r, S.o) : null; head = w == null ? (g.winners?.includes(this.me) ? `⏰ Round ${N} goes to you` : `⏰ Round ${N} goes to ${n}`) : w < 0 ? `🤝 Round ${N} is a tie!` : w === k ? `🎉 You won round ${N}!` : `${n} won round ${N}`;
      body = result(g) + (stop != null ? `<p>${stoppedText(g, k, them.name)}</p>` : '');
      if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv.load(); } }   // with this one counted
    else {
      const p = before(L, g), fresh = !r || (r.t[k] == null && !r.s[k]);
      if (p && fresh && p.status === 'done' && !dropped(p)) body += result(p);   // the last round, until this one starts
      if (!my) { head = `⏳ ${n}’s turn`; body += `<p>${r?.t[k] != null ? r.t[k] < 0 ? `You ${this.time(-1)}. ` : `You finished round ${N} in <b>${this.time(r.t[k])}</b>. ` : `${n} starts round ${N}. `}We’ll tell you when it’s your turn.</p>`; }
      else if (r && r.t[k] == null && r.s[k]) head = '⏱️ Your clock is running!';
      else if (r && r.t[1 - k] != null) { head = `Round ${N}: can you beat ${n}?`; body += `<p>${n} has finished this puzzle. The clock starts when you tap Start and <b>keeps going</b> even if you leave, so pick a good time.</p>`; }
      else { head = `Round ${N}`; body += '<p>You go first on this one. The clock starts when you tap Start and <b>keeps going</b> even if you leave, so pick a good time.</p>'; }
      if (g.deadline) body += `<p>⏰ ${timeLeft(g)}${my ? ' to play' : ` for ${n} to play`}.</p>`;
    }
    body = this.headLine(S, k, them.name) + body + matchHTML(g, k, them.name) + (done && this.rv.ready ? rivalBox(this.rv.get(them.id), them.name, `All-time in ${this.c.label.replace(/^\S+\s/, '')}`) : '') + guestNote();
    const cell = (x, j, o) => { const a = roundWinner(x, o); return `<span class="${a === j ? 'won' : ''}">${j === k ? (x.t[j] != null ? this.time(x.t[j]) + plus(x, j, o) : '') || (x.s[j] ? '⏱️ playing' : '·') : x.t[j] != null ? (x.t[k] != null ? this.time(x.t[j]) + plus(x, j, o) : '✅ done') : x.s[j] ? '⏱️ playing' : '·'}</span>`; };
    const list = rounds(L, g).filter((x) => x.state?.r?.[0]).slice(-10).reverse();   // the newest 10 rounds the list has
    const next = done && stop == null ? (later ? `<button class="wide go" data-du="open" data-v="${esc(later.id)}">${later.status === 'active' && later.turn === this.me ? `▶️ Play round ${+matchOf(later).n + 1}` : `➡️ On to round ${+matchOf(later).n + 1}`}</button>`
      : `<button class="wide go" data-du="next" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : `▶️ Play round ${N + 1}`}</button>`) : '';
    return `<h2>${head}</h2>${err}<div class="du-vs"><div><span class="du-av">${avatarHTML(this.me, '🙂')}</span>You</div><strong>${(() => { const t = tally(g); return `${t.w[k]}–${t.w[1 - k]}`; })()}</strong>${themLink(them, `<span class="du-av">${avatarHTML(them.id, '🙂')}</span>`)}</div>${body}
      ${my ? `<button class="wide go" data-du="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : r && r.t[k] == null && r.s[k] ? '▶️ Keep going' : '▶️ Start'}</button>` : ''}${next}
      ${done && stop != null ? `<button class="wide go" data-du="again">🔁 Start a new match with ${n}</button>` : ''}
      ${!done && !my && ['off', 'install'].includes(this.push) ? `<button class="wide" data-du="bell">🔔 Tell me when it’s my turn</button>` : ''}
      ${list.length ? `<div style="margin-top:14px"><div class="du-r"><b>You</b><b>Round</b><b>${n}</b></div>${list.map((x) => `<div class="du-r">${cell(x.state.r[0], k, x.state.o)}<b>${+matchOf(x).n + 1}</b>${cell(x.state.r[0], 1 - k, x.state.o)}</div>`).join('')}</div>` : ''}
      <button class="wide" data-du="close">☰ Back</button>${stop == null && !later ? '<button class="wide" data-du="end">🏁 End the match</button>' : ''}`;
  }
  gameHTML(err) {
    if (matchOf(this.row)) return this.matchScreen(err);
    const g = this.row, S = g.state, k = this.seat(), them = g.players[1 - k], s = score(S), done = g.status === 'done', my = !done && g.turn === this.me, r = S.r[S.r.length - 1], n = esc(them.name);
    const last = [...S.r].reverse().find((x) => roundWinner(x, S.o) != null), w = last && roundWinner(last, S.o), i = last && S.r.indexOf(last) + 1; wantAvatars(g.players.map((p) => p.id));
    let head, body = '';
    if (done) { const won = g.winners?.includes(this.me), tie = g.winners?.length > 1; head = tie ? '🤝 It’s a tie!' : won ? '🏆 You won!' : `${n} won this time`; if (S.quit != null) body = `<p>${lateText(S, k, them.name) || `${S.quit === k ? 'You' : n} ended the challenge.`}</p>`;
      if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv.load(); }   // with this one counted
      if (this.rv.ready) body += rivalBox(this.rv.get(them.id), them.name, `All-time in ${this.c.label.replace(/^\S+\s/, '')}`); }
    else if (!my) { head = `⏳ ${n}’s turn`; body = `<p>${r?.t[k] != null && r.t[1 - k] == null ? r.t[k] < 0 ? `You ${this.time(-1)}. ` : `You finished in <b>${this.time(r.t[k])}</b>. ` : ''}We’ll show who won as soon as they finish.</p>`; }
    else if (r && r.t[k] == null) { head = r.s[k] ? '⏱️ Your clock is running!' : r.t[1 - k] != null ? `Can you beat ${n}?` : `Round ${S.r.length} of ${+S.o.rounds}`; body = r.s[k] ? '' : `<p>${r.t[1 - k] != null ? `${n} has finished this puzzle. Now it’s your turn!` : 'You go first on this one.'} The clock starts when you tap Start and <b>keeps going</b> even if you leave, so pick a good time.</p>`; }
    else { head = `Round ${S.r.length + 1} of ${+S.o.rounds}`; body = '<p>You go first on this one. The clock <b>keeps going</b> once you start, even if you leave.</p>'; }
    const hs = headStart(S.o), plus = (x, j) => (hs && hs.seat === j && x.t[j] >= 0 ? ` <small>−${hs.s}s</small>` : '');
    const res = last && (done || last === r || my) ? `<p style="font-size:21px"><b>Round ${i}: ${w < 0 ? '🤝 a tie!' : w === k ? '🎉 you won!' : `${n} won`}</b><br>You ${this.time(last.t[k])}${plus(last, k)} · ${n} ${this.time(last.t[1 - k])}${plus(last, 1 - k)}</p>${this.c.about?.(last.z) || ''}` : '';
    const cell = (x, j) => { const a = roundWinner(x, S.o); return `<span class="${a === j ? 'won' : ''}">${j === k ? (x.t[j] != null ? this.time(x.t[j]) + plus(x, j) : '') || (x.s[j] ? '⏱️ playing' : '·') : x.t[j] != null ? (x.t[k] != null ? this.time(x.t[j]) + plus(x, j) : '✅ done') : x.s[j] ? '⏱️ playing' : '·'}</span>`; };
    if (!done && g.deadline) body += `<p>⏰ ${timeLeft(g)}${my ? ' to make your move' : ` for ${n} to move`}.</p>`;
    body = this.headLine(S, k, them.name) + body + guestNote();
    return `<h2>${head}</h2>${err}<div class="du-vs"><div><span class="du-av">${avatarHTML(this.me, '🙂')}</span>You</div><strong>${s[k]}–${s[1 - k]}</strong>${themLink(them, `<span class="du-av">${avatarHTML(them.id, '🙂')}</span>`)}</div>${res}${body}
      ${my ? `<button class="wide go" data-du="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : r && r.t[k] == null && r.s[k] ? '▶️ Keep going' : '▶️ Start'}</button>` : ''}
      ${done ? `<button class="wide go" data-du="again">🔁 Play ${n} again</button>` : ''}
      ${!done && !my && ['off', 'install'].includes(this.push) ? `<button class="wide" data-du="bell">🔔 Tell me when it’s my turn</button>` : ''}
      ${S.r.length ? `<div style="margin-top:14px"><div class="du-r"><b>You</b><b>Round</b><b>${n}</b></div>${S.r.map((x, j) => `<div class="du-r">${cell(x, k)}<b>${j + 1}</b>${cell(x, 1 - k)}</div>`).join('')}</div>` : ''}
      <button class="wide" data-du="close">☰ Back</button>${done ? '<button class="wide" data-du="hide">🗑️ Take off my list</button>' : '<button class="wide" data-du="quit">🏳️ End the challenge</button>'}`;
  }

  // ---- what the buttons do
  async tap(a, v) {
    if (a === 'sign') { if (await this.c.signIn('Challenges need an account, so your friend can find you.')) { await this.start(); } return; }
    if (a === 'open') return this.open(v); if (a === 'close') return this.close();
    if (a === 'new') { this.err = ''; this.people = null; this.show('new'); this.rv.load(); try { this.people = await friendPeople(); } catch (e) { this.people = []; this.err = e.message; } if (this.view === 'new') this.draw(); return; }
    if (a === 'who') { this.pick = v; this.draw(); return; }
    if (a === 'limit') { setLimit(+v); this.draw(); return; }
    if (a === 'share') { this.said = sharedSaid(await shareLink(this.url, `📬 ${account.user.name} challenged you to ${this.c.label}!`)); this.draw(); return; }
    if (a === 'relink') { await shareLink(linkFor(v), `📬 ${account.user.name} challenged you to ${this.c.label}!`); return; }
    if (a === 'unlink') { await cancelLink(v).catch(() => {}); this.pull?.(); return; }
    if (a === 'set') { const [k, x] = v.split(':'); this.o[k] = k === 'rounds' || k === 'hs' ? +x : x; this.draw(); return; }
    if (a === 'hw') { this.hw = v === 'me' ? 'me' : 'them'; this.draw(); return; }
    if (a === 'again') { this.rv.load(); const k = this.seat(), o = this.row.state.o; this.pick = this.row.players[1 - k].id; this.o = { ...this.o, ...o, rounds: 1 }; if (!headStart(o)) this.o.hs = 0; else this.hw = o.hb === k ? 'me' : 'them'; return this.create(); }
    if (a === 'create') return this.create(); if (a === 'play') return this.play();
    if (a === 'bell') { try { this.push = await notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; this.close(); await hideGame(id).catch(() => {}); this.pull?.(); return; }
    if (a === 'quit') { this.el.querySelector('[data-du=quit]').outerHTML = '<div class="du-seg" style="margin-top:12px"><span style="width:100%">End it? Your friend wins.</span><button data-du="quit2">🏳️ End it</button><button data-du="keep">Keep playing</button></div>'; return; }
    if (a === 'keep') { this.draw(); return; }
    if (a === 'end') { this.el.querySelector('[data-du=end]').outerHTML = `<div class="du-seg" style="margin-top:12px"><span style="width:100%">${END_ASK}</span><button data-du="end2">🏁 End it</button><button data-du="keep">Keep playing</button></div>`; return; }
    if (a === 'end2') { const row = await this.work(() => endMatch(this.row)); if (row) { this.row = row; this.pull?.(); } this.draw(); return; }
    if (a === 'next') return this.next();
    if (a === 'quit2') { const k = this.seat(), S = structuredClone(this.row.state); S.quit = k; await this.move({ state: S, done: true, winners: [this.row.players[1 - k].id], resign: true, summary: `${account.user.name} ended the challenge` }); this.draw(); }
  }
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message; if (e.stale) await this.reload(); return null; } finally { this.busy = false; if (!this.el.hidden) this.draw(); } }
  async reload() { try { const g = await getGame(this.row.id); if (g) this.row = g; } catch (e) { this.err = e.message; } }
  move(m) { return this.work(async () => { this.row = await makeMove(this.row, m); return this.row; }); }
  // The choices saved in the challenge. The challenger is seat 0, or seat 1 on a 🔗 link (whoever takes it is seat 0); k: my seat in a match I'm picking up.
  choices(link, k = link ? 1 : 0) { const o = { ...this.o, rounds: 1 }; if (+o.hs > 0) o.hb = this.hw === 'me' ? k : 1 - k; else { delete o.hs; delete o.hb; } return o; }
  // 🔁 The next round of this match (this.row is its newest round, finished), started by me straight away
  async next(o) {
    const g = this.row; if (!g || g.status !== 'done' || ended(g) != null) return;
    const k = this.seat(g), S = g.state, t = tally(g);
    const row = await this.work(() => nextRound(g, { game: this.c.game, label: this.c.label, turn: this.me, state: { v: 1, o: o || S.o, sn: S.sn || ['', ''], r: [], st: k }, summary: `${account.user.name} started round ${t.n + 1}` }));
    if (!row) return; this.row = row; this.watch(); this.show('game'); this.pull?.();
    if (row.status === 'active' && row.turn === this.me) return this.play();
  }
  async create() {
    const cur = this.pick && this.pick !== 'link' ? this.matchWith(this.pick) : null;
    if (cur) {   // 🔁 a match with them already: go to it, or pick it up with these choices
      this.pick = null; if (cur.status === 'active') return this.open(cur.id);
      this.row = cur; return this.next(this.choices(false, this.seat(cur)));
    }
    if (this.pick === 'link') {   // 🔗 whoever opens it is seat 0 and plays the first round
      const url = await this.work(() => makeLink({ game: this.c.game, label: this.c.label, state: { v: 1, o: this.choices(true), sn: ['', this.c.seen?.() || ''], r: [], match: newMatch() }, summary: `${account.user.name} challenged you` }));
      if (url) { this.url = url; this.said = ''; this.pick = null; this.show('sent'); this.pull?.(); }
      return;
    }
    const row = await this.work(() => createGame({ game: this.c.game, label: this.c.label, players: [this.me, this.pick], turn: this.me, state: { v: 1, o: this.choices(false), sn: [this.c.seen?.() || '', ''], r: [], match: newMatch() }, summary: `${account.user.name} started a match` }));
    if (row) { window.jgUsage?.start('duel'); this.row = row; this.watch(); this.show('game'); }
  }
  watch() {
    this.stopWatch?.(); const id = this.row.id; history.replaceState(null, '', `${location.pathname}?g=${id}`);
    notifications.status().then((s) => { this.push = s; if (this.view === 'game' && !this.el.hidden) this.draw(); }).catch(() => {});
    this.stopWatch = watchGames(async () => { if (this.busy || this.el.hidden || this.row?.id !== id) return; try { const g = await getGame(id); if (g && this.row?.id === id && g.version > this.row.version && !this.busy) { this.row = g; this.draw(); } } catch (e) { /* later */ } }, id);
  }
  async open(id) {
    this.err = ''; this.show('wait');
    if (!this.me) { this.err = 'Sign in to open this challenge.'; this.draw(); if (!await this.c.signIn('This is a challenge from a friend.')) return; }
    await this.retry(); if (!this.pull) this.start().catch(() => {});   // the list too, for the start screen once this closes
    try { const g = await getGame(id); if (!g || g.state?.v !== 1) throw new Error('That challenge isn’t here any more.'); this.row = g; this.watch(); this.show('game'); } catch (e) { this.err = e.message; this.draw(); }
  }
  // Start (or go on with) my puzzle. The start time goes to the database first, then the puzzle shows.
  async play() {
    const k = this.seat(), S = structuredClone(this.row.state); let r = S.r[S.r.length - 1];
    if (!r || (r.t[0] != null && r.t[1] != null)) { S.sn[k] = this.c.seen?.() || ''; const id = this.row.id, z = await this.c.puzzle(S.o, [S.sn[k], S.sn[1 - k]], (+S.match?.n || 0) + S.r.length, `${id}.${(+S.match?.n || 0) + S.r.length}`); if (!z || this.row?.id !== id) return; newRound(S, z); r = S.r[S.r.length - 1]; }
    if (!r.s[k]) { r.s[k] = Date.now(); if (!await this.move({ state: S, turn: this.me, summary: `${account.user.name} is solving round ${S.r.length}` })) return; r = this.row.state.r[S.r.length - 1]; }
    this.el.hidden = true; this.playing = { id: this.row.id, n: S.r.length - 1 };
    window.jgUsage?.way('duel');
    this.c.play(r.z, { t0: Math.min(Date.now(), r.s[k]), name: this.row.players[1 - k].name, round: (+S.match?.n || 0) + S.r.length, rounds: S.match ? 0 : S.o.rounds });   // 🔁 a match: rounds 0 (no end)
  }
  // The play screen is done: ms, or -1 for giving up. Kept on the device until the database has it.
  async finish(ms) {
    const p = this.playing; if (!p) return; this.playing = null;
    try { localStorage.setItem(this.PEND, JSON.stringify({ ...p, me: this.me, ms: ms < 0 ? -1 : Math.min(TOP, Math.max(1, Math.round(ms))) })); } catch (e) { /* private mode */ }
    this.mem = { ...p, me: this.me, ms: ms < 0 ? -1 : Math.min(TOP, Math.max(1, Math.round(ms))) };
    this.show('game'); await this.retry(); this.draw();
  }
  async retry() {
    let p = this.mem; try { p ||= JSON.parse(localStorage.getItem(this.PEND)); } catch (e) { /* */ } if (!p || p.me !== this.me) return;
    const gone = () => { this.mem = null; try { localStorage.removeItem(this.PEND); } catch (e) { /* */ } };
    try {
      const g = await getGame(p.id), r = g?.state?.r?.[p.n], k = g ? this.seat(g) : -1; if (!r || k < 0 || r.t[k] != null || g.status !== 'active' || g.turn !== this.me) { gone(); if (g && this.row?.id === g.id) this.row = g; return; }
      const S = g.state; r.t[k] = p.ms; if (this.c.seen) S.sn[k] = this.c.seen(); const a = afterFinish(S), w = roundWinner(r, S.o), nm = account.user.name;
      const row = await makeMove(g, { state: S, turn: a.done ? null : g.players[a.turn].id, done: a.done, winners: a.done ? a.winners.map((i) => g.players[i].id) : null,
        summary: S.match ? (w == null ? `${nm} finished round ${(+S.match.n || 0) + 1}. Can you beat them?` : w < 0 ? `Round ${(+S.match.n || 0) + 1} was a tie` : `${g.players[w].name} won round ${(+S.match.n || 0) + 1}`)
          : a.done ? 'The challenge is finished' : w == null ? `${nm} finished round ${p.n + 1}. Can you beat them?` : w < 0 ? `Round ${p.n + 1} was a tie` : `${g.players[w].name} won round ${p.n + 1}` });
      gone(); if (!this.row || this.row.id === row.id) this.row = row; this.err = '';
      // 🔁 the round is over: the next one is mine to start (made now, so the match shows whose turn it is)
      if (S.match && a.done) { try { const t = tally(row); await nextRound(row, { game: this.c.game, label: this.c.label, turn: this.me, state: { v: 1, o: S.o, sn: S.sn || ['', ''], r: [], st: k }, summary: `${nm} is starting round ${t.n + 1}` }); } catch (e) { /* the match rests: ▶️ Play round shows on its screen */ } this.pull?.(); }
    } catch (e) { this.err = `Your time is safe on this device, but it hasn’t been sent yet. ${e.message}`; clearTimeout(this.rt); this.rt = setTimeout(() => this.retry().then(() => this.redraw()), 15000); }
  }
}
