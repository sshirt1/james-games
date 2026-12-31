// 📬 Take-turns challenges: one player makes something, the other guesses it later, then it's their turn to make one.
// Shared by Mind Meter (a clue for a secret spot on the meter) and Two Truths (two truths and a lie), on top of async.js,
// with the same 📬 box, New challenge screen, ⏰ time limits, 🔗 links and ⚔️ records as the other challenges (rivals.js).
//
// The saved game (jg_async_games.state): { v: 1, t: 'turns', o: { rounds }, r: [round, …] }
//   round: { by: who made it (0 or 1), d: what they made (the game's own, small), a: the guess (null until guessed), p: [points for seat 0, seat 1] }
// Each player makes o.rounds of them, taking turns: whoever just guessed makes the next one, so whenever it comes
// back to you there's something to do. The last guess ends the game; most points wins.
// 🔁 Head to head (Two Truths) is a match that keeps going since Dec 31, 2026 (match.js): each round is its own saved game
// (state.match, o.rounds 1: each makes one and guesses one), and whoever guessed last makes the first one of the next round.
// The challenger makes the first one on the New challenge screen, before it's sent (a 🔗 link too: the challenger is seat 1
// there and whoever takes the link guesses first, which is what jg_async_offer_take() expects).
//
// A game makes one:
//   const ch = new TakeTurns({ game: 'two-truths', label: '🤥 Two Truths',
//     intro: 'html',                     // how it works, shown in the 📬 box until you've had a challenge
//     thing: 'set of sentences',         // what's made, in buttons and lines ("✏️ Write your clue")
//     give: (el, ctx) => Promise<d | null>,      // draw the "make one" screen in el; null: they went back
//     guess: (el, d, ctx) => Promise<a | null>,  // draw the "guess it" screen in el
//     points: (d, a) => [giver, guesser],        // what each one gets
//     reveal: (d, a, ctx) => html,               // the answer, after a guess (ctx.mine: I made it; ctx.name: the other one's name)
//     line: (d, a, ctx) => html,                 // one short line for the list of rounds
//     changed: () => {},                         // the start screen should draw its box again (ch.card())
//     signIn: (why) => Promise<boolean>,
//     modes: [['miss', '💔 Keep going', 'until 3 misses', rounds], ['ten', '🔟 10 turns', '5 each, out of 40', 5]] });
//       a 🤝 team game: both score together (turns-rules.js), nobody wins, and each mode keeps your best score with each friend.
//       points(d, a, S) then gives the points together.
//   ctx: { name: the friend's name, n: this player's turn number (1…), of: how many each, mine }
//   ch.card()  the start screen's 📬 box     ch.start()  look up my challenges (and opens ?g= and ?challenge= links)
import { account } from './account.js';
import { listGames, getGame, createGame, makeMove, friendPeople, hideGame, watchGames, notifications, setBadge, timeLeft, LIMIT, setLimit, makeLink, myLinks, cancelLink, shareLink, linkFor } from './async.js';
import { guestNote } from './guest.js';
import { avatarHTML, wantAvatars, onAvatars } from './avatar.js';
import { challengesHTML, recent, rowRecord, veteran, Rivals, rivalHTML, rivalBox, themLink, limitHTML, linkPickHTML, linkRowsHTML, linkSentHTML, sharedSaid, lateText } from './rivals.js';
import { openSignIn } from './cloudlogin.js';
import { matchOf, matchRows, inBox, matchNote, matchGo, matchHTML, matchWith, newMatch, nextRound, endMatch, tally, ended, dropped, stoppedText, scoreText, END_ASK } from './match.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ROUNDS = { 2: '2 each', 3: '3 each', 5: '5 each' };

// the rules: turns-rules.js (no page code, so the test runs it in Node)
import { total, next, score, made, give, guess, team, together, misses, MISSES } from './turns-rules.js';
export { total, next, score, made, give, guess, team, together, misses, MISSES };

const CSS = `.tt-ov{position:fixed;inset:0;z-index:40;overflow:auto;-webkit-overflow-scrolling:touch;background:var(--tt-bg,#f3f0fb);color:#2b2540;padding:calc(12px + env(safe-area-inset-top)) 12px calc(40px + env(safe-area-inset-bottom));font:600 18px/1.35 Fredoka,ui-rounded,system-ui,sans-serif;text-align:center;box-sizing:border-box}
.tt-ov *{box-sizing:border-box}.tt-card{max-width:640px;margin:0 auto;background:#fff;border-radius:26px;padding:16px 14px 18px;box-shadow:0 6px 24px rgba(30,20,60,.18)}
.tt-ov h2{margin:4px 0 8px;font-size:27px;line-height:1.15}.tt-ov h3{margin:14px 0 6px;font-size:20px}.tt-ov p{margin:8px 0}
.tt-b{display:block;width:100%;min-height:60px;margin:10px 0 0;padding:8px 14px;border:0;border-radius:18px;background:#eeeaf8;color:#2b2540;font:inherit;font-size:19px;cursor:pointer;text-decoration:none;line-height:1.2}
.tt-b.go{background:#1a7f4b;color:#fff}.tt-b:disabled{opacity:.45;cursor:default}.tt-b small{display:block;font-size:15px;font-weight:500;opacity:.9}
.tt-row{display:flex;align-items:center;gap:10px;width:100%;min-height:62px;margin-top:8px;padding:6px 12px;border:0;border-radius:18px;background:#eeeaf8;color:inherit;font:inherit;text-align:left;font-weight:600;line-height:1.2;cursor:pointer}.tt-row.me{background:#ffe066}.tt-row>span:nth-child(2){flex:1;min-width:0;overflow-wrap:anywhere}
.tt-av{flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:26px}.tt-av svg,.tt-av img{width:100%;height:100%}
.tt-vs{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;margin:8px 0}.tt-vs>div,.tt-vs>a{display:grid;justify-items:center;gap:4px;font-weight:700;overflow-wrap:anywhere}.tt-vs .tt-av{width:70px;height:70px;font-size:42px}.tt-vs strong{font-size:44px;line-height:1}
.tt-seg{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:6px 0 12px}.tt-seg button{min-height:54px;min-width:84px;padding:0 14px;border:0;border-radius:16px;background:#eeeaf8;color:inherit;font:inherit;font-weight:700;cursor:pointer}.tt-seg button[aria-pressed=true]{background:#1a7f4b;color:#fff}
.tt-err{background:#ffe3e3;color:#8a1c1c;border-radius:14px;padding:10px}
.tt-list{margin-top:14px;text-align:left}.tt-list>div{display:flex;gap:8px;align-items:flex-start;padding:8px 4px;border-top:2px solid #eeeaf8;font-size:16px;font-weight:500}.tt-list>div>b{flex:none;width:28px;text-align:center}.tt-list>div>span{flex:1;min-width:0;overflow-wrap:anywhere}
.tt-reveal{margin:10px 0;padding:10px;border-radius:18px;background:#f6f3ff}
.tt-ov .jgch-row,.tt-ov .jgch-link{background:#eeeaf8}.tt-ov .jgch-row.hot,.tt-ov .jgch-link.on{background:#ffe066}.tt-ov .jgch-seg button{background:#eeeaf8}.tt-ov .jgch-seg button[aria-pressed=true]{background:#1a7f4b}
.tt-box h3{margin:0 0 6px}.tt-team{font-size:22px;font-weight:800;margin:4px 0 10px}`;

export class TakeTurns {
  constructor(o) {
    this.c = o; this.games = null; this.links = []; this.err = ''; this.row = null; this.view = ''; this.busy = false; this.push = 'off';
    this.pick = null; this.people = null; this.o = { rounds: 3 }; this.m = o.modes?.[0]?.[0] || null;
    if (!document.getElementById('ttCss')) { const s = document.createElement('style'); s.id = 'ttCss'; s.textContent = CSS; document.head.append(s); }
    this.el = document.createElement('div'); this.el.className = 'tt-ov'; this.el.hidden = true; if (o.bg) this.el.style.setProperty('--tt-bg', o.bg); document.body.append(this.el);
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-tt]'); if (b && !b.disabled) this.tap(b.dataset.tt, b.dataset.v); });
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-tt]'); if (b && !b.disabled && !b.closest('.tt-ov')) this.tap(b.dataset.tt, b.dataset.v); });   // the start screen's box (the overlay has its own)
    for (const k of ['keydown', 'keyup']) this.el.addEventListener(k, (e) => e.stopPropagation());   // typing here isn't the game's shortcuts
    onAvatars(() => this.redraw()); this.rv = new Rivals(o.game, () => this.redraw());   // ⚔️ all-time records against each friend
  }
  get me() { return account.user?.id || null; }
  get name() { return this.c.label.replace(/^\S+\s/, ''); }
  seat(row = this.row) { return row.players.findIndex((p) => p.id === this.me); }
  mine(g) { return g.state?.t === 'turns'; }
  // 🤝 A team game's best score together with this friend in this mode (whole games only, not stopped or run out of time)
  best(themId, m, skip) {
    const n = (this.games || []).filter((g) => this.mine(g) && g.id !== skip && g.status === 'done' && g.state.m === m && g.state.quit == null && !g.state.late && g.players.some((p) => p.id === themId)).map((g) => together(g.state));
    return n.length ? Math.max(...n) : null;
  }
  modeName(m) { const x = this.c.modes?.find(([k]) => k === m); return x ? x[1] : ''; }
  hearts(S) { const left = MISSES - misses(S); return `${'❤️'.repeat(Math.max(0, left))}${'🤍'.repeat(Math.min(MISSES, MISSES - left))}`; }
  // the score line for a 🤝 team game: "🎯 12 together · ❤️❤️🤍" or "🎯 12 of 40"
  teamLine(S) { return S.m === 'miss' ? `🎯 ${together(S)} together · ${this.hearts(S)}` : `🎯 ${together(S)} of ${4 * 2 * (+S.o.rounds || 5)}`; }
  redraw(same = false) { if (same) return; this.c.changed?.(); for (const e of document.querySelectorAll('[data-tt-box]')) e.innerHTML = this.card(); if (!this.el.hidden && this.view !== 'play') this.draw(); }

  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges with each friend's record, and New challenge
  card() {
    const intro = `<p>${this.c.intro}</p>`;
    if (!this.me) return `<div class="tt-box"><h3>📬 Challenge a friend</h3>${intro}<button class="tt-b" data-tt="sign">🔑 Sign in to challenge a friend</button></div>`;
    const L = matchRows((this.games || []).filter((g) => this.mine(g))).filter((g) => !matchOf(g) || inBox(g)), mine = L.filter((g) => g.status === 'active' && g.turn === this.me), wait = L.filter((g) => g.status === 'active' && g.turn !== this.me);
    const items = [...mine, ...wait, ...L.filter((g) => g.status === 'done' && matchOf(g)), ...recent(L.filter((g) => !matchOf(g)))].map((g) => {
      const k = this.seat(g), them = g.players[1 - k], s = score(g.state), my = g.status === 'active' && g.turn === this.me, tie = g.winners?.length > 1, won = g.winners?.includes(this.me), sc = `${s[k]}–${s[1 - k]}`, nx = next(g.state);
      if (matchOf(g)) return { id: g.id, them, hot: my, left: timeLeft(g), go: g.status === 'active' && my ? (nx?.kind === 'guess' ? '🤔 Guess' : '✏️ Your go') : matchGo(g, this.me), rec: rowRecord(this.rv, them), note: matchNote(g, k, this.me) };
      const T = team(g.state), b = T && this.best(them.id, g.state.m);
      return { id: g.id, them, hot: my, left: timeLeft(g), go: g.status === 'done' ? '👀 See' : my ? (nx?.kind === 'guess' ? '🤔 Guess' : '✏️ Your go') : '⏳ Waiting',
        rec: T ? (b != null ? `🏆 Best together: ${b}` : `🤝 ${esc(this.modeName(g.state.m))}`) : this.c.modes ? '' : rowRecord(this.rv, them),
        note: T ? `${g.status === 'done' ? '🏁 ' : `${my ? 'Your turn' : 'Their turn'} · `}${this.teamLine(g.state)}` : g.status === 'done' ? `${tie ? '🤝 Tie' : won ? '🏆 You won' : `${esc(them.name)} won`} ${sc}` : `${my ? 'Your turn' : 'Their turn'} · ${sc}` };
    });
    wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = this.games == null || (this.c.modes ? this.games.some((g) => this.mine(g)) : veteran(this.games.filter((g) => this.mine(g)), this.rv));
    return `<div class="tt-box"><h3>📬 ${old ? 'Challenges' : 'Challenge a friend'}</h3>${old ? '' : intro}${this.err && this.el.hidden ? `<p class="tt-err">${esc(this.err)}</p>` : ''}${challengesHTML(items, { attr: 'tt', face: (id) => avatarHTML(id, '🙂') })}${linkRowsHTML(this.links, 'tt')}<button class="tt-b ${mine.length ? '' : 'go'}" data-tt="new">📬 New challenge</button></div>`;
  }
  async start() {
    if (!this.me) { this.redraw(); return; }
    const pull = async () => { try { [this.games, this.links] = await Promise.all([listGames(this.c.game), myLinks(this.c.game)]); this.err = ''; setBadge(this.games.filter((g) => g.status === 'active' && g.turn === this.me).length); } catch (e) { this.err = e.message; }
      // 🖐️ redraw an open screen only when something changed: every 20 seconds and on each return to the page it checks, and a screen rebuilt under a finger loses the tap
      const key = JSON.stringify([this.games, this.links, this.err]); this.redraw(key === this.pulled); this.pulled = key; };
    this.pull = pull; this.rv.load();
    const q = new URLSearchParams(location.search), id = q.get('g'), who = q.get('challenge');
    if (id && !this.opened) { this.opened = true; this.open(id); }
    else if (who && !this.opened) { this.opened = true; history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile or the ⚔️ Challenges page
    await pull();
    this.stopList ||= watchGames(() => { if (this.el.hidden || this.view !== 'play') this.pull(); }, null, { live: false });
  }

  // ---- screens
  show(v) { this.view = v; this.el.hidden = false; this.draw(); this.el.scrollTop = 0; }
  close() { this.stopWatch?.(); this.stopWatch = null; this.row = null; this.view = ''; this.el.hidden = true; this.el.innerHTML = ''; if (/[?&]g=/.test(location.search)) history.replaceState(null, '', location.pathname); this.c.changed?.(); this.pulled = null; this.pull?.(); }
  draw() {
    if (this.view === 'play' || this.view === 'retry') return;
    const err = this.err ? `<p class="tt-err" role="alert">${esc(this.err)}</p>` : '';
    const y = this.el.scrollTop;
    this.el.innerHTML = `<div class="tt-card">${this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${linkSentHTML(this.url, this.said, 'tt')}<button class="tt-b" data-tt="close">☰ Back</button>` : this.view === 'game' ? this.gameHTML(err) : this.view === 'shown' ? this.shownHTML(err) : `<p>⏳ One moment…</p>${err}<button class="tt-b" data-tt="close">☰ Back</button>`}</div>`;
    this.el.scrollTop = y;
  }
  newHTML(err) {
    const P = this.people; if (P) wantAvatars(P.map((p) => p.id));
    const cur = !this.c.modes && this.pick && this.pick !== 'link' ? this.matchWith(this.pick) : null, going = cur?.status === 'active';
    const mline = (p) => { const g = !this.c.modes && this.matchWith(p.id); if (!g) return ''; const t = tally(g); return `<small class="jgr">🔁 Your match${g.status === 'active' ? '' : ' is resting'}: ${t.n ? esc(scoreText(t, this.seat(g), p.name)) : 'round 1'}</small>`; };
    return `<h2>📬 New challenge</h2><p>${esc(this.c.label)}</p>${err}<h3>Who?</h3>${!P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="tt-row ${this.pick === p.id ? 'me' : ''}" data-tt="who" data-v="${esc(p.id)}" aria-pressed="${this.pick === p.id}"><span class="tt-av">${avatarHTML(p.id, '🙂')}</span><span>${esc(p.name)}${this.c.modes ? '' : this.rv.ready ? rivalHTML(this.rv.get(p.id), p.name) : ''}${mline(p)}</span><b>${this.pick === p.id ? '✅' : ''}</b></button>`).join('') : '<p>You don’t have any friends here yet. <a href="../#friends">👥 Add one</a> by their username, or send a link.</p>'}${P ? linkPickHTML(this.pick === 'link', 'tt') : ''}
      ${P ? `${this.c.modes ? `<h3>How do you want to play?</h3>${this.c.modes.map(([k, n, about]) => { const b = this.pick && this.pick !== 'link' ? this.best(this.pick, k) : null; return `<button class="tt-row ${this.m === k ? 'me' : ''}" data-tt="mode" data-v="${k}" aria-pressed="${this.m === k}"><span>${esc(n)}<small class="jgr">${esc(about)}${b != null ? ` · 🏆 your best together: ${b}` : ''}</small></span><b>${this.m === k ? '✅' : ''}</b></button>`; }).join('')}` : going ? '<p>You already have a match going with them. It keeps going until one of you ends it.</p>' : ''}${cur ? '' : limitHTML(LIMIT, 'tt')}
      ${going ? `<button class="tt-b go" data-tt="open" data-v="${esc(cur.id)}">▶️ Go to your match</button>` : `<button class="tt-b go" data-tt="first" ${this.pick && !this.busy ? '' : 'disabled'}>✏️ ${esc(cur ? 'Make the first one of the next round' : this.c.first || 'Make your first one')}<small>${this.pick === 'link' ? 'Then you get the link to send' : 'Then it goes to your friend'}</small></button>`}` : ''}<button class="tt-b" data-tt="close">☰ Back</button>`;
  }
  // The finished game, or where it stands
  gameHTML(err) {
    const g = this.row, S = g.state, k = this.seat(), them = g.players[1 - k], s = score(S), done = g.status === 'done', my = !done && g.turn === this.me, nx = next(S), n = esc(them.name);
    wantAvatars(g.players.map((p) => p.id));
    let head, body = '';
    const last = [...S.r].reverse().find((r) => r.a != null);
    const T = team(S), M = matchOf(g), N = M ? (+M.n || 0) + 1 : 0, stop = M ? ended(g) : null, t = M && tally(g);
    const later = M && (this.games || []).filter((x) => this.mine(x) && matchOf(x)?.id === M.id && +matchOf(x).n > +M.n).sort((a, b) => +matchOf(b).n - +matchOf(a).n)[0];
    if (done && T) { const tot = together(S), b = this.best(them.id, S.m, g.id); head = `🏁 ${tot} point${tot === 1 ? '' : 's'} together!`;
      body = S.quit != null ? `<p>${S.late ? '⏰ Time ran out, so the game ended.' : `${S.quit === k ? 'You' : n} ended the game.`}</p>` : `<p>${b == null ? `Your first ${esc(this.modeName(S.m))} game with ${n}. Play again to beat it!` : tot > b ? `🎉 A new best for you two (it was ${b})!` : tot === b ? 'That ties your best together!' : `Your best together is ${b}.`}</p>`; }
    else if (done && M && dropped(g)) { head = '🏁 Match over'; body = `<p>${stoppedText(g, k, them.name)}</p>`; }
    else if (done && M) { const won = g.winners?.includes(this.me), tie = g.winners?.length > 1; head = tie ? `🤝 Round ${N} is a tie!` : won ? `🎉 You won round ${N}!` : `${n} won round ${N}`;
      body = `${S.late ? `<p>${lateText(S, k, them.name)}</p>` : `<p>${s[k]} points to ${s[1 - k]}.</p>`}${stop != null ? `<p>${stoppedText(g, k, them.name)}</p>` : ''}`;
      if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv.load(); }
      if (this.rv.ready) body += rivalBox(this.rv.get(them.id), them.name, `All-time in ${this.name}`); }
    else if (done) { const won = g.winners?.includes(this.me), tie = g.winners?.length > 1; head = tie ? '🤝 It’s a tie!' : won ? '🏆 You won!' : `${n} won this time`; if (S.quit != null) body = `<p>${lateText(S, k, them.name) || `${S.quit === k ? 'You' : n} ended the challenge.`}</p>`;
      if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv.load(); }   // with this one counted
      if (this.rv.ready) body += rivalBox(this.rv.get(them.id), them.name, `All-time in ${this.name}`); }
    else if (!my) head = `⏳ ${n}’s turn`;
    else head = nx?.kind === 'guess' ? `🤔 ${n} sent you one!` : `✏️ Your turn to make one`;
    // what happened to the one I made last, once they've guessed it (the one I just guessed is shown straight after guessing)
    const sofar = M && !done && last ? this.soFar(g) : '';   // 🔁 this round's points
    if (last && !done && (last.by === k || !my)) body = `<div class="tt-reveal">${this.c.reveal(last.d, last.a, this.ctx(last.by === k))}</div>${sofar}${body}`;
    else body = sofar + body;
    if (!done) {
      if (my && nx?.kind === 'guess') body += `<p>Take your time. There’s no clock once you open it.</p>`;
      if (my && nx?.kind === 'give') body += S.m === 'miss' ? `<p>Then it goes to ${n}. Keep going until 3 misses!</p>` : M ? `<p>Round ${N}: you each make one and guess one. Then it goes to ${n}.</p>` : `<p>Make your ${made(S, k) + 1} of ${+S.o.rounds}. Then it goes to ${n}.</p>`;
      if (!my) body += `<p>We’ll tell you when it’s your turn.</p>`;
      if (g.deadline) body += `<p>⏰ ${timeLeft(g)}${my ? ' for your turn' : ` for ${n}’s turn`}.</p>`;
    }
    if (M) body += matchHTML(g, k, them.name);
    body += guestNote();
    const list = S.r.filter((r) => r.a != null).map((r, i) => `<div><b>${i + 1}</b><span>${r.by === k ? '✏️ You made: ' : `✏️ ${n} made: `}${this.c.line(r.d, r.a, this.ctx(r.by === k))}<br>${T ? (r.p[0] ? `+${r.p[0]} together` : '💔 A miss') : r.by === k ? `${n} got ${r.p[1 - k]}, you got ${r.p[k]}` : `You got ${r.p[k]}, ${n} got ${r.p[1 - k]}`}</span></div>`).join('');
    return `<h2>${head}</h2>${err}<div class="tt-vs"><div><span class="tt-av">${avatarHTML(this.me, '🙂')}</span>You</div><strong>${T ? '🤝' : M ? `${t.w[k]}–${t.w[1 - k]}` : `${s[k]}–${s[1 - k]}`}</strong>${themLink(them, `<span class="tt-av">${avatarHTML(them.id, '🙂')}</span>`)}</div>${T ? `<p class="tt-team">${this.teamLine(S)}</p>` : ''}${body}
      ${my ? `<button class="tt-b go" data-tt="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : nx?.kind === 'guess' ? '🤔 Open it' : `✏️ ${esc(this.c.make || 'Make one')}`}</button>` : ''}
      ${done && M && stop == null ? (later ? `<button class="tt-b go" data-tt="open" data-v="${esc(later.id)}">${later.status === 'active' && later.turn === this.me ? `✏️ Play round ${+matchOf(later).n + 1}` : `➡️ On to round ${+matchOf(later).n + 1}`}</button>` : `<button class="tt-b go" data-tt="next" ${this.busy ? 'disabled' : ''}>✏️ Play round ${N + 1}</button>`) : ''}
      ${done && (!M || stop != null) ? `<button class="tt-b go" data-tt="again">🔁 ${M ? `Start a new match with ${n}` : `Play ${n} again`}${T ? `<small>${esc(this.modeName(S.m))}</small>` : ''}</button>` : ''}
      ${!done && !my && ['off', 'install'].includes(this.push) ? '<button class="tt-b" data-tt="bell">🔔 Tell me when it’s my turn</button>' : ''}
      ${list ? `<div class="tt-list">${list}</div>` : ''}
      <button class="tt-b" data-tt="close">☰ Back</button>${M ? (stop == null && !later ? '<button class="tt-b" data-tt="end">🏁 End the match</button>' : '') : done ? '<button class="tt-b" data-tt="hide">🗑️ Take off my list</button>' : '<button class="tt-b" data-tt="quit">🏳️ End the challenge</button>'}`;
  }
  // Straight after a guess: the answer, then on to making mine
  shownHTML(err) {
    const g = this.row, S = g.state, k = this.seat(), r = this.just, them = g.players[1 - k], done = g.status === 'done', s = score(S), T = team(S);
    return `${err}<div class="tt-reveal">${this.c.reveal(r.d, r.a, this.ctx(false))}</div><div class="tt-vs"><div><span class="tt-av">${avatarHTML(this.me, '🙂')}</span>You</div><strong>${T ? '🤝' : matchOf(g) ? (() => { const t = tally(g); return `${t.w[k]}–${t.w[1 - k]}`; })() : `${s[k]}–${s[1 - k]}`}</strong><div><span class="tt-av">${avatarHTML(them.id, '🙂')}</span>${esc(them.name)}</div></div>${T ? `<p class="tt-team">${this.teamLine(S)}</p>` : matchOf(g) ? this.soFar(g) : ''}
      ${done && matchOf(g) && ended(g) == null ? `<button class="tt-b go" data-tt="next" ${this.busy ? 'disabled' : ''}>✏️ ${esc(this.c.make || 'Make one')}<small>Round ${tally(g).n + 1} starts with yours</small></button><button class="tt-b" data-tt="see">🏁 See the round</button>` : done ? '<button class="tt-b go" data-tt="see">🏁 See who won</button>' : `<button class="tt-b go" data-tt="play" ${this.busy ? 'disabled' : ''}>✏️ ${esc(this.c.make || 'Make one')}<small>Then it goes to ${esc(them.name)}</small></button><button class="tt-b" data-tt="see">☰ Later</button>`}`;
  }
  // 🔁 a match's big number counts rounds won, so this round's points go on their own line
  soFar(g) { const S = g.state, k = this.seat(g), s = score(S), n = esc(g.players[1 - k].name), N = (+matchOf(g).n || 0) + 1;
    return `<p class="tt-team">${g.status === 'done' ? `Round ${N}` : `Round ${N} so far`}: you ${s[k]}, ${n} ${s[1 - k]}</p>`; }
  ctx(mine) { const g = this.row, k = this.seat(g); return { name: g.players[1 - k].name, mine, n: made(g.state, k) + 1, of: g.state.m === 'miss' || matchOf(g) ? 0 : +g.state.o.rounds, team: team(g.state), m: g.state.m || null, S: g.state }; }

  // ---- the game's own screen (make one, or guess one), inside the same overlay
  async gamePart(f) {
    this.view = 'play'; this.el.hidden = false; this.el.innerHTML = '<div class="tt-card tt-play"></div>'; this.el.scrollTop = 0;
    try { return await f(this.el.firstChild); } finally { if (this.view === 'play') this.view = ''; }
  }

  // ---- what the buttons do
  async tap(a, v) {
    if (a === 'sign') { if (await (this.c.signIn || openSignIn)('Challenges need an account, so your friend can find you.')) { await this.start(); } return; }
    if (a === 'open') return this.open(v); if (a === 'close') return this.close();
    if (a === 'new') { this.err = ''; this.people = null; this.show('new'); this.rv.load(); try { this.people = await friendPeople(); } catch (e) { this.people = []; this.err = e.message; } if (this.view === 'new') this.draw(); return; }
    if (a === 'who') { this.pick = v; this.draw(); return; }
    if (a === 'rounds') { if (ROUNDS[v]) this.o.rounds = +v; this.draw(); return; }
    if (a === 'mode') { if (this.c.modes?.some(([k]) => k === v)) this.m = v; this.draw(); return; }
    if (a === 'limit') { setLimit(+v); this.draw(); return; }
    if (a === 'share') { this.said = sharedSaid(await shareLink(this.url, `📬 ${account.user.name} challenged you to ${this.c.label}!`)); this.draw(); return; }
    if (a === 'relink') { await shareLink(linkFor(v), `📬 ${account.user.name} challenged you to ${this.c.label}!`); return; }
    if (a === 'unlink') { await cancelLink(v).catch(() => {}); this.pull?.(); return; }
    if (a === 'first') return this.create();
    if (a === 'again') { this.rv.load(); const k = this.seat(); this.pick = this.row.players[1 - k].id; this.o = { ...this.o, rounds: matchOf(this.row) ? 1 : +this.row.state.o.rounds || 3 }; if (this.c.modes && this.row.state.m) this.m = this.row.state.m; this.stopWatch?.(); this.row = null; return this.create(); }
    if (a === 'play') return this.play();
    if (a === 'drop') { this.unsent = null; if (this.row) this.show('game'); else this.close(); return; }
    if (a === 'see') { this.just = null; this.show('game'); return; }
    if (a === 'bell') { try { this.push = await notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; this.close(); await hideGame(id).catch(() => {}); this.pull?.(); return; }
    if (a === 'quit') { this.el.querySelector('[data-tt=quit]').outerHTML = `<div class="tt-seg" style="margin-top:12px"><span style="width:100%">${team(this.row.state) ? 'End it? The game stops for both of you.' : 'End it? Your friend wins.'}</span><button data-tt="quit2">🏳️ End it</button><button data-tt="keep">Keep playing</button></div>`; return; }
    if (a === 'keep') { this.draw(); return; }
    if (a === 'end') { this.el.querySelector('[data-tt=end]').outerHTML = `<div class="tt-seg" style="margin-top:12px"><span style="width:100%">${END_ASK}</span><button data-tt="end2">🏁 End it</button><button data-tt="keep">Keep playing</button></div>`; return; }
    if (a === 'end2') { const row = await this.work(() => endMatch(this.row)); if (row) { this.row = row; this.pull?.(); } this.show('game'); return; }
    if (a === 'next') return this.next();
    if (a === 'quit2') { const k = this.seat(), S = structuredClone(this.row.state); S.quit = k; await this.move({ state: S, done: true, winners: team(S) ? [] : [this.row.players[1 - k].id], resign: true, summary: `${account.user.name} ended the ${team(S) ? 'game' : 'challenge'}` }); this.draw(); }
  }
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; if (this.view !== 'play') this.draw(); try { return await f(); } catch (e) { this.err = e.message; if (e.stale) await this.reload(); return null; } finally { this.busy = false; if (!this.el.hidden && this.view !== 'play') this.draw(); } }
  async reload() { if (!this.row) return; try { const g = await getGame(this.row.id); if (g) this.row = g; } catch (e) { this.err = e.message; } }
  move(m) { return this.work(async () => { this.row = await makeMove(this.row, m); return this.row; }); }

  // New challenge: make the first one, then send it (or make the link)
  matchWith(id) { return matchWith((this.games || []).filter((g) => this.mine(g)), id); }
  // 🔁 The next round of this match (this.row is its newest round, finished): I make the first one
  async next() {
    const g = this.row; if (!g || g.status !== 'done' || ended(g) != null) return;
    const M = matchOf(g), later = (this.games || []).find((x) => this.mine(x) && matchOf(x)?.id === M.id && +matchOf(x).n > +M.n);
    const row = later || await this.work(() => nextRound(g, { game: this.c.game, label: this.c.label, turn: this.me, state: { v: 1, t: 'turns', o: { ...g.state.o, rounds: 1 }, r: [], st: this.seat(g) }, summary: `${account.user.name} is making round ${tally(g).n + 1}` }));
    if (!row) { this.show('game'); return; } this.row = row; this.just = null; this.watch(); this.pull?.();
    if (row.status === 'active' && row.turn === this.me) return this.play(); this.show('game');
  }
  async create() {
    const cur = !this.c.modes && this.pick && this.pick !== 'link' ? this.matchWith(this.pick) : null;
    if (cur) { this.pick = null; if (cur.status === 'active') return this.open(cur.id); this.row = cur; return this.next(); }   // 🔁 pick up the match with them
    const who = this.pick, link = who === 'link', o = { ...this.o }, mode = this.c.modes?.find(([k]) => k === this.m);
    if (!mode) o.rounds = 1;   // 🔁 head to head: a match, one round a saved game
    if (mode) o.rounds = mode[3] || 5;   // 🤝 a team game: the mode decides the turns
    const nm = link ? 'your friend' : this.people?.find((p) => p.id === who)?.name || this.games?.flatMap((g) => g.players).find((p) => p.id === who)?.name || 'your friend';
    const d = this.unsent?.id === 'new' ? this.unsent.d : await this.gamePart((el) => this.c.give(el, { name: nm, n: 1, of: mode?.[0] === 'miss' || !mode ? 0 : +o.rounds, mine: true, team: !!mode, m: mode?.[0] || null }));
    if (d == null) { if (this.people) this.show('new'); else this.close(); return; }
    this.show('wait');
    const S = { v: 1, t: 'turns', o, r: [], ...(mode ? { m: mode[0] } : { match: newMatch() }) };
    if (link) {   // 🔗 whoever opens it is seat 0 and guesses first
      give(S, 1, d);
      const url = await this.work(() => makeLink({ game: this.c.game, label: this.c.label, state: S, summary: `${account.user.name} challenged you` }));
      if (url) { this.unsent = null; this.url = url; this.said = ''; this.pick = null; this.show('sent'); this.pull?.(); window.jgUsage?.start('duel'); } else this.keepUnsent('new', d);
      return;
    }
    give(S, 0, d);
    const row = await this.work(() => createGame({ game: this.c.game, label: this.c.label, players: [this.me, who], turn: who, state: S, summary: `${account.user.name} sent you a challenge` }));
    if (row) { this.unsent = null; window.jgUsage?.start('duel'); this.row = row; this.pick = null; this.watch(); this.show('game'); this.pull?.(); } else this.keepUnsent('new', d);
  }
  watch() {
    this.stopWatch?.(); const id = this.row.id; history.replaceState(null, '', `${location.pathname}?g=${id}`);
    notifications.status().then((s) => { this.push = s; if (this.view === 'game' && !this.el.hidden) this.draw(); }).catch(() => {});
    this.stopWatch = watchGames(async () => { if (this.busy || this.el.hidden || this.view === 'play' || this.row?.id !== id) return; try { const g = await getGame(id); if (g && this.row?.id === id && g.version > this.row.version && !this.busy && this.view !== 'play') { this.row = g; if (this.view === 'game') this.draw(); } } catch (e) { /* later */ } }, id);
  }
  async open(id) {
    this.err = ''; this.show('wait');
    if (!this.me) { this.err = 'Sign in to open this challenge.'; this.draw(); if (!await (this.c.signIn || openSignIn)('This is a challenge from a friend.')) return; }
    if (!this.pull) this.start().catch(() => {});   // the list too, for the start screen once this closes
    try { const g = await getGame(id); if (!g || !this.mine(g)) throw new Error('That challenge isn’t here any more.'); this.row = g; this.watch(); this.show('game'); } catch (e) { this.err = e.message; this.draw(); }
  }
  // My turn: guess theirs, or make mine
  async play() {
    await this.reload(); const g = this.row; if (!g || g.status !== 'active' || g.turn !== this.me) { this.show('game'); return; }
    const k = this.seat(), S = structuredClone(g.state), nx = next(S), nm = account.user.name;
    if (!nx || nx.seat !== k) { this.show('game'); return; }
    if (nx.kind === 'guess') {
      const r = S.r[S.r.length - 1], a = await this.gamePart((el) => this.c.guess(el, r.d, this.ctx(false)));
      if (a == null || this.row?.id !== g.id) { if (this.row?.id === g.id) this.show('game'); return; }
      const pts = this.c.points(r.d, a, S), w = guess(S, k, a, pts);
      this.view = 'wait';
      const row = await this.move({ state: S, turn: w.done ? null : this.me, done: w.done, winners: w.done ? w.winners.map((i) => g.players[i].id) : null,
        summary: w.done ? (team(S) ? `🏁 ${together(S)} points together` : matchOf(g) ? (w.winners.length > 1 ? `Round ${tally(g).n + 1} was a tie` : `${g.players[w.winners[0]].name} won round ${tally(g).n + 1}`) : 'The challenge is finished') : `${nm} guessed yours and is making the next one` });
      if (!row) { this.show('game'); return; }
      window.jgUsage?.way('duel');
      if (w.done && matchOf(row) && !team(S)) nextRound(row, { game: this.c.game, label: this.c.label, turn: this.me, state: { v: 1, t: 'turns', o: { ...S.o, rounds: 1 }, r: [], st: k }, summary: `${nm} is making round ${tally(row).n + 1}` }).then(() => this.pull?.()).catch(() => {});   // 🔁 my turn to start the next round
      this.just = row.state.r[row.state.r.length - 1]; this.show('shown'); return;
    }
    const d = this.unsent?.id === g.id ? this.unsent.d : await this.gamePart((el) => this.c.give(el, this.ctx(true)));
    if (d == null || this.row?.id !== g.id) { if (this.row?.id === g.id) this.show('game'); return; }
    give(S, k, d); this.view = 'wait';
    const row = await this.move({ state: S, turn: g.players[1 - k].id, summary: `${nm} sent you a new one` });
    this.just = null; if (row) { this.unsent = null; this.show('game'); } else this.keepUnsent(g.id, d);
  }
  // It didn't save (no internet?): keep what they made, so Try again sends it without making it again
  keepUnsent(id, d) {
    this.unsent = { id, d }; this.view = 'retry'; this.el.hidden = false;
    this.el.innerHTML = `<div class="tt-card"><h2>📶 That didn’t send yet</h2>${this.err ? `<p class="tt-err" role="alert">${esc(this.err)}</p>` : ''}<p>What you made is kept. Try again when you’re online.</p><button class="tt-b go" data-tt="${id === 'new' ? 'first' : 'play'}">🔁 Try again</button><button class="tt-b" data-tt="drop">✖ Throw it away</button></div>`;
  }
}
