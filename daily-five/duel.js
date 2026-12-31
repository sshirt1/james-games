// 📬 Daily Five challenges: two friends get the same five words and play whenever they like, even at the same time. Until both have
// finished all five, each only sees how many words the other has finished: the results stay in the database (daily_five_duel() in
// supabase/daily_five.sql, which also decides who won). Fewest guesses wins, a miss is 7, and time only breaks a tie.
// Each guess is saved as it's made, so leaving or changing devices never gives a word back.
// 🔁 Since Dec 31, 2026 a challenge is a match that keeps going (pinochle/js/match.js): each set of 5 words is one round, saved
// by itself with state.match, and the next 5 words are ready as soon as both have finished. Either player can 🏁 End the match.
import * as E from './engine.js';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// 📏 The rules picked for new challenges (E.RULES), on this device. A challenge keeps the sender's rules in state.o, and
// daily_five_duel() plays by them too.
const RULES = 'dailyFive.v1.duelRules', rulesNow = () => { try { return E.rules(JSON.parse(localStorage.getItem(RULES))); } catch (e) { return E.rules(); } };
const ruled = (o) => { const t = Object.keys(E.RULES).filter((k) => o?.[k]).map((k) => E.RULES[k].join(' ')).join(' · '); return t ? `<p class="ruled">📏 ${t}</p>` : ''; };
const clock = (ms) => { const s = Math.floor(ms / 1000); return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)} hr ${Math.floor(s / 60) % 60} min`; };
const HEAD = '<h3>📬 Challenge a friend</h3><p>You both get the same 5 words. Play whenever you can! You won’t see how the other did until you’ve both finished. Then 5 new words are ready, and the match keeps going as long as you both play.</p>';

export class Duels {
  // o: { screen(html), menu(), open(board), title(), signIn(why), me(), client(), inMenu() }
  constructor(o) {
    this.o = o; this.games = null; this.row = null; this.mine = []; this.err = ''; this.view = ''; this.busy = false; this.push = 'off'; this.asked = new URLSearchParams(location.search).get('g');
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b && !b.disabled) this.tap(b.dataset.d, b.dataset.v); });
  }
  // async.js and avatar.js need the accounts, so they load only for someone signed in (the game still opens offline)
  async lib() { return (this.L ||= await Promise.all([import('../pinochle/js/async.js'), import('../pinochle/js/avatar.js'), import('../pinochle/js/rivals.js'), import('../pinochle/js/guest.js'), import('../pinochle/js/match.js')]).then(([a, v, r, gu, M]) => { v.onAvatars(() => this.redraw()); this.rv = new r.Rivals('daily-five', () => this.redraw()); return { ...a, ...v, ...r, ...gu, M }; })); }
  seat(g = this.row) { return g.players.findIndex((p) => p.id === this.o.me()); }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  face(id) { return `<span class="av">${this.L?.avatarHTML(id, '🙂') || '🙂'}</span>`; }
  async rpc(args) { const { data, error } = await this.o.client().sb.rpc('daily_five_duel', args); if (error) throw new Error(/fetch|network/i.test(error.message) ? 'Couldn’t reach the games server. Check your internet and try again.' : error.message); return data; }

  // ---- the start screen's box
  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges with each friend's record, and New challenge
  card() {
    if (!this.o.me()) return `${HEAD}<button class="wide" data-d="sign">🔑 Sign in to challenge a friend</button>`;
    const M = this.L?.M, L0 = (this.games || []).filter((g) => g.state?.v === 1), L = M ? M.matchRows(L0).filter((g) => !M.matchOf(g) || M.inBox(g)) : L0, left = (g) => E.ROUNDS - (g.state.c?.[this.seat(g)] || 0), open = L.filter((g) => g.status === 'active');
    const items = this.L ? [...open.filter(left), ...open.filter((g) => !left(g)), ...L.filter((g) => g.status === 'done' && M.matchOf(g)), ...this.L.recent(L.filter((g) => !M.matchOf(g)))].map((g) => {
      const t = this.them(g), done = g.status === 'done', my = !done && left(g), tie = g.winners?.length > 1, won = g.winners?.includes(this.o.me());
      if (M.matchOf(g)) { const k = this.seat(g), x = M.tally(g), sc = x.n ? ` · ${x.w[k]}–${x.w[1 - k]} so far` : '';   // 🔁 a match's newest round
        return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? M.matchGo(g, this.o.me()) : my ? '▶️ Play' : '⏳ Waiting', rec: this.L.rowRecord(this.rv, t),
          note: done ? M.matchNote(g, k, this.o.me()) : `Round ${x.n + 1} · You: ${E.ROUNDS - left(g)} of 5 · Them: ${g.state.c?.[1 - k] || 0} of 5${sc}` }; }
      return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', rec: this.L.rowRecord(this.rv, t),
        note: done ? (tie ? '🤝 It’s a tie' : won ? '🏆 You won' : `${esc(t.name)} won`) : `You: ${E.ROUNDS - left(g)} of 5 · Them: ${g.state.c?.[1 - this.seat(g)] || 0} of 5` };
    }) : [];
    this.L?.wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = !this.L || this.games == null || this.L.veteran(this.games, this.rv);
    return `${old ? '<h3>📬 Challenges</h3>' : HEAD}${this.err ? `<p class="err">${esc(this.err)}</p>` : ''}${this.L ? this.L.challengesHTML(items, { attr: 'd', face: (id) => this.L.avatarHTML(id, '🙂') }) + this.L.linkRowsHTML(this.links, 'd') : ''}<button class="wide" data-d="new">📬 New challenge</button>`;
  }
  redraw() { if (this.o.inMenu()) { document.getElementById('duels').innerHTML = this.card(); } else if (this.view) this.draw(); }
  async pull() { try { const L = await this.lib(); [this.games, this.links] = await Promise.all([L.listGames('daily-five'), L.myLinks('daily-five')]); this.err = ''; } catch (e) { this.err = e.message; }
    const key = JSON.stringify([this.games, this.links, this.err]); if (key === this.pulled) return; this.pulled = key;   // 🖐️ redraw only when something changed, so a tap isn't lost
    if (this.o.inMenu()) this.redraw(); }
  async start() {
    await this.lib(); this.stop ||= this.L.watchGames(() => (this.view === 'game' ? this.look() : this.o.inMenu() && this.pull()), null, { live: false });   // checks now and then: no live connection needed
    this.rv.load(); if (this.asked) this.link(); else await this.pull();
    const who = new URLSearchParams(location.search).get('challenge'); if (who && this.o.me()) { history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile
  }
  link() { const id = this.asked; if (!id) return; this.asked = null; if (this.o.me()) this.openGame(id); else { this.asked = id; if (!this.told) { this.told = true; this.o.signIn('A friend sent you a challenge.'); } } }

  // ---- its screens
  shut() { this.view = ''; this.row = null; clearInterval(this.tick); if (/[?&]g=/.test(location.search) && !this.asked) history.replaceState(null, '', location.pathname); }
  back() { clearInterval(this.tick); this.view = 'game'; this.draw(); }
  draw() {
    const err = this.err ? `<p class="err" role="alert">${esc(this.err)}</p>` : '';
    this.o.screen(`<div class="card">${this.view === 'new' ? this.newHTML(err + this.rulesHTML()) : this.view === 'sent' ? `${this.L.linkSentHTML(this.url, this.said, 'd')}<button class="wide" data-d="close">☰ Back</button>` : this.row ? this.gameHTML(err + ruled(this.row.state?.o)) : `<p>⏳ One moment…</p>${err}<button class="wide" data-d="close">☰ Back</button>`}</div>`);
  }
  rulesHTML() {
    const o = rulesNow(), row = (k, t) => `<button class="row tog" data-d="rule" data-v="${k}" aria-pressed="${o[k]}"><span class="av">${E.RULES[k][0]}</span><span>${E.RULES[k][1]}<small>${t}</small></span><b>${o[k] ? '✅ On' : '⬜ Off'}</b></button>`;
    return `<div class="rules"><h3>📏 Rules you both play by</h3>${row('s', 'Every guess has to fit what you know.')}${row('c', 'One letter off counts, if it could have been the word.')}</div>`;
  }
  // Every new challenge (a friend, a link, Challenge again) carries the rules picked above
  withRules() {
    if (!this.L || this.L.ruled) return; const { createGame, makeLink } = this.L, add = (x) => (x?.state?.v === 1 && !x.state.o ? { ...x, state: { ...x.state, o: this.view === 'game' && this.row?.state?.o ? E.rules(this.row.state.o) : rulesNow() } } : x);   // 🔁 Challenge again: the same rules
    Object.assign(this.L, { ruled: true, createGame: (x) => createGame(add(x)), makeLink: (x) => makeLink(add(x)) });
  }
  newHTML(err) {
    const P = this.people && [...this.people].sort((a, b) => (b.id === this.pick) - (a.id === this.pick)); if (P) this.L.wantAvatars(P.map((p) => p.id));
    return `<h2>📬 New challenge</h2>${err}${this.L.limitHTML(this.L.LIMIT, 'd')}<p>Who gets the same 5 words as you?</p>${!P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => { const cur = this.L.M.matchWith((this.games || []).filter((g) => g.state?.v === 1), p.id); return `<button class="row" data-d="create" data-v="${esc(p.id)}" ${this.busy ? 'disabled' : ''}>${this.face(p.id)}<span>${esc(p.name)}${this.rv?.ready ? this.L.rivalHTML(this.rv.get(p.id), p.name) : ''}${cur ? `<small class="jgr">🔁 ${cur.status === 'active' ? 'Your match is going' : 'Your match is resting'}</small>` : ''}</span><b>${cur ? '▶️ Go' : '📬 Send'}</b></button>`; }).join('') : '<p>You don’t have any friends here yet. <a href="../#friends">👥 Add one</a> by their username, or send a link.</p>'}${P ? `<button class="row" data-d="create" data-v="link" ${this.busy ? 'disabled' : ''}><span class="av">🔗</span><span>Send a link<small style="display:block;font-weight:500">For someone without an account. They can play as a guest.</small></span><b>🔗 Make</b></button>` : ''}<button class="wide" data-d="close">☰ Back</button>`;
  }
  gameHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), n = esc(them.name), over = g.status === 'done', fin = this.mine.filter((x) => x.t), mid = this.mine.length > fin.length, theirs = st.c?.[1 - k] || 0;
    const M = this.L.M.matchOf(g) ? this.L.M : null, N = M ? (+st.match.n || 0) + 1 : 0, stop = M ? M.ended(g) : null;   // 🔁 a round of a match
    const later = M && (this.games || []).filter((x) => M.matchOf(x)?.id === st.match.id && +M.matchOf(x).n > +st.match.n).sort((a, b) => +M.matchOf(b).n - +M.matchOf(a).n)[0];
    this.L.wantAvatars(g.players.map((p) => p.id));
    const how = (x) => (x.n < E.MISS ? `${x.n} guess${x.n > 1 ? 'es' : ''}${x.k ? ' 🎯' : ''}` : 'missed it'), dots = (x, w) => `<pre aria-hidden="true">${(x.g || []).map((t) => E.marks(t, w).map((m) => E.DOTS[m]).join('')).join('\n')}</pre>`;
    let head, body, table;
    if (over && st.r) {
      const T = E.totals(st.r), tie = g.winners?.length > 1, won = g.winners?.includes(this.o.me()), byTime = !tie && T[0].n === T[1].n;
      head = M ? (tie ? `🤝 Round ${N} is a tie!` : won ? `🎉 You won round ${N}!` : `${n} won round ${N}`) : tie ? '🤝 It’s a tie!' : won ? '🏆 You won!' : `${n} won this time`;
      body = `<p><b>${T[k].n}</b> guesses to <b>${T[1 - k].n}</b>${byTime ? `, so time decided it: <b>${clock(T[k].t)}</b> to <b>${clock(T[1 - k].t)}</b>` : ''}.</p>`;
      table = st.r.map((x, i) => `<div class="t"><span class="${x[k].n < x[1 - k].n ? 'w' : ''}">${how(x[k])}<br><small>⏱️ ${clock(x[k].t)}</small>${dots(x[k], st.w[i])}</span><b>${esc(st.w[i])}</b><span class="${x[1 - k].n < x[k].n ? 'w' : ''}">${how(x[1 - k])}<br><small>⏱️ ${clock(x[1 - k].t)}</small>${dots(x[1 - k], st.w[i])}</span></div>`).join('');
    } else {
      head = over && M && M.dropped(g) ? '🏁 Match over' : over ? (g.winners?.includes(this.o.me()) ? (M ? `⏰ Round ${N} goes to you` : '🏆 You win!') : M ? `⏰ Round ${N} goes to ${n}` : `${n} wins`) : fin.length === E.ROUNDS ? '✅ All 5 done!' : fin.length || mid ? `${M ? `Round ${N} · ` : ''}Word ${fin.length + 1} of 5` : M ? `Round ${N}` : `You and ${n}`;
      body = over && M && M.dropped(g) ? `<p>${M.stoppedText(g, k, them.name)}</p>` : over ? `<p>${this.L.lateText(st, k, them.name) || `${st.quit === k ? 'You' : n} ended the challenge.`}</p>` : fin.length === E.ROUNDS ? `<p>Now it’s up to ${n}. We’ll show who won as soon as they finish.</p>`
        : `<p>${theirs ? `${n} has finished <b>${theirs} of 5</b>. ` : ''}Fewest guesses wins, and time only breaks a tie. The clock starts when you see a word and <b>keeps going</b> if you leave it. Stop between words any time.</p>`;
      table = Array.from({ length: E.ROUNDS }, (_, i) => { const x = this.mine[i]; return `<div class="t"><span>${x?.t ? how(x) : x ? '✏️ playing' : '·'}</span><b>${x?.t ? esc(st.w[i]) : `Word ${i + 1}`}</b><span>${i < theirs ? '✅ done' : '·'}</span></div>`; }).join('');
    }
    if (over) { if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv?.load(); } if (this.rv?.ready) body += this.L.rivalBox(this.rv.get(them.id), them.name, 'All-time in Daily Five'); }   // ⚔️ with this one counted
    if (!over && g.deadline) body += `<p>⏰ ${this.L.timeLeft(g)} to play${fin.length === E.ROUNDS ? ` for ${n}` : ''}.</p>`;
    if (M) body += (over && stop != null && !M.dropped(g) ? `<p>${M.stoppedText(g, k, them.name)}</p>` : '') + M.matchHTML(g, k, them.name);
    body += this.L.guestNote();
    const sum = fin.reduce((a, x) => a + x.n, 0);
    return `<h2>${head}</h2>${err}<div class="vs"><div>${this.face(this.o.me())}You</div><strong>vs</strong>${this.L.themLink(them, this.face(them.id))}</div>${body}
      ${!over && fin.length < E.ROUNDS ? `<button class="wide play" data-d="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : mid ? '▶️ Keep going' : `▶️ Play word ${fin.length + 1}`}</button>` : ''}${over && M && stop == null ? (later ? `<button class="wide play" data-d="open" data-v="${esc(later.id)}">▶️ On to round ${+M.matchOf(later).n + 1}</button>` : `<button class="wide play" data-d="next" ${this.busy ? 'disabled' : ''}>▶️ Play round ${N + 1}</button>`) : over ? `<button class="wide play" data-d="create" data-v="${esc(them.id)}" ${this.busy ? 'disabled' : ''}>🔁 ${M ? `Start a new match with ${n}` : `Challenge ${n} again`}</button>` : ''}
      <div style="margin-top:14px"><div class="t" style="border:0"><b style="text-transform:none">You${!over && sum ? ` (${sum})` : ''}</b><span></span><b style="text-transform:none">${n}</b></div>${table}</div>
      ${!over && fin.length === E.ROUNDS && ['off', 'install'].includes(this.push) ? '<button class="wide" data-d="bell">🔔 Tell me when they finish</button>' : ''}<button class="wide" data-d="close">☰ Back</button>${M ? (stop == null && !later ? '<button class="wide" data-d="end">🏁 End the match</button>' : '') : over ? '<button class="wide" data-d="hide">🗑️ Take off my list</button>' : '<button class="wide" data-d="quit">🏳️ End the challenge</button>'}`;
  }

  // ---- what the buttons do
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message; return null; } finally { this.busy = false; if (this.view) this.draw(); } }
  got(d) { this.row = d.game; this.mine = d.mine; }
  async tap(a, v) {
    if (a === 'rule') { const o = rulesNow(); try { localStorage.setItem(RULES, JSON.stringify({ ...o, [v]: !o[v] })); } catch (e) { /* private mode */ } this.draw(); return; }
    if (a === 'create') this.withRules();
    if (a === 'sign') { await this.o.signIn('Challenges need an account, so your friend can find you.'); return; }
    if (a === 'open') { this.openGame(v); return; }
    if (a === 'close') { this.view = ''; this.o.menu(); this.pull(); return; }
    if (a === 'new') { this.err = ''; this.people = null; this.row = null; this.view = 'new'; this.draw(); try { await this.lib(); this.rv.load(); this.people = await (await this.lib()).friendPeople(); } catch (e) { this.people = []; this.err = e.message; } if (this.view === 'new') this.draw(); return; }
    if (a === 'limit') { this.L.setLimit(+v); this.L.LIMIT = +v; this.draw(); return; }
    if (a === 'share') { this.said = this.L.sharedSaid(await this.L.shareLink(this.url, `🖐️ ${this.o.client().account.user.name} challenged you to Daily Five!`)); this.draw(); return; }
    if (a === 'relink') { await this.L.shareLink(this.L.linkFor(v), `🖐️ ${this.o.client().account.user.name} challenged you to Daily Five!`); return; }
    if (a === 'unlink') { await this.L.cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'end') { document.querySelector('[data-d=end]').outerHTML = `<p style="margin:14px 0 0"><b>${this.L.M.END_ASK}</b></p><button class="wide" data-d="end2">🏁 Yes, end it</button><button class="wide" data-d="keep">Keep playing</button>`; return; }
    if (a === 'end2') { await this.work(async () => { await this.L.M.endMatch(this.row); const d = await this.rpc({ p_id: this.row.id }); this.got(d); }); this.pull(); return; }
    if (a === 'next') return this.next();
    if (a === 'create' && v !== 'link') { const cur = this.L.M.matchWith((this.games || []).filter((g) => g.state?.v === 1), v); if (cur) { if (cur.status === 'active') return this.openGame(cur.id); this.row = cur; return this.next(); } }   // 🔁 a match with them already
    if (a === 'create' && v === 'link') {   // 🔗 whoever opens it gets the same 5 words
      const url = await this.work(() => this.L.makeLink({ game: 'daily-five', label: '🖐️ Daily Five', state: { v: 1, w: E.pick(E.ROUNDS), c: [0, 0], match: this.L.M.newMatch() }, summary: `${this.o.client().account.user.name} sent you 5 words.` }));
      if (url) { this.url = url; this.said = ''; this.view = 'sent'; this.draw(); } return;
    }
    if (a === 'create') {
      const meId = this.o.me(), row = await this.work(() => this.L.createGame({ game: 'daily-five', label: '🖐️ Daily Five', players: [meId, v], turn: v, state: { v: 1, w: E.pick(E.ROUNDS), c: [0, 0], match: this.L.M.newMatch() }, summary: `${this.o.client().account.user.name} sent you 5 words.` }));
      if (row) { window.jgUsage?.start('duel'); await this.openGame(row.id); } return;
    }
    if (a === 'play') { this.play(); return; }
    if (a === 'bell') { try { this.push = await this.L.notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; await this.L.hideGame(id).catch(() => {}); this.view = ''; this.o.menu(); this.pull(); return; }
    if (a === 'quit') { document.querySelector('[data-d=quit]').outerHTML = '<p style="margin:14px 0 0"><b>End it? Your friend wins.</b></p><button class="wide" data-d="quit2">🏳️ Yes, end it</button><button class="wide" data-d="keep">Keep playing</button>'; return; }
    if (a === 'keep') { this.draw(); return; }
    if (a === 'quit2') await this.work(async () => { const d = await this.rpc({ p_id: this.row.id }); this.got(d); if (d.game.status !== 'active') return; const k = this.seat(); this.row = await this.L.makeMove(d.game, { state: { ...d.game.state, quit: k }, done: true, winners: [this.them().id], resign: true, summary: `${this.o.client().account.user.name} ended the challenge.` }); });
  }
  // 🔁 The next 5 words of this match (this.row is its newest round, finished). Both can play them; it's my friend's to start.
  async next() {
    const g = this.row, M = this.L.M; if (!g || g.status !== 'done' || M.ended(g) != null) return;
    const later = (this.games || []).find((x) => M.matchOf(x)?.id === g.state.match.id && +M.matchOf(x).n > +g.state.match.n);
    const row = later || await this.work(() => this.newRound(g)); if (row) await this.openGame(row.id);
  }
  newRound(g) { const M = this.L.M; return M.nextRound(g, { game: 'daily-five', label: '🖐️ Daily Five', turn: this.them(g).id, state: { v: 1, w: E.pick(E.ROUNDS), c: [0, 0], ...(g.state.o ? { o: g.state.o } : {}) }, summary: `Round ${M.tally(g).n + 1}: 5 new words are ready.` }); }   // the match keeps its rules (state.o)
  async openGame(id) {
    this.err = ''; this.row = null; this.view = 'game'; this.draw();
    try { await this.lib(); const d = await this.rpc({ p_id: id }); if (this.view !== 'game') return; this.got(d); history.replaceState(null, '', `${location.pathname}?g=${id}`); this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {}); } catch (e) { this.err = e.message; }
    if (this.view === 'game') this.draw();
  }
  async look() { const r = this.row; if (!r || this.busy) return; try { const d = await this.rpc({ p_id: r.id }); if (this.view === 'game' && this.row?.id === r.id && !this.busy && d.game.version > this.row.version) { this.got(d); this.draw(); } } catch (e) { /* later */ } }
  // The word's start goes to the database first (that's when its clock starts), then it shows
  async play() {
    const n = this.mine.filter((x) => x.t).length, was = this.mine[n], d = await this.work(() => this.rpc({ p_id: this.row.id, p_n: n, p_tries: was?.g || [] })); if (!d) return; this.got(d);
    const x = this.mine[n], id = this.row.id; if (!x || x.t || this.row.status !== 'active') { this.draw(); return; }
    this.view = ''; const t0 = was ? Math.min(Date.now(), x.s) : Date.now(), b = { mode: 'duel', w: this.row.state.w[n], tries: [...x.g], title: '', o: E.rules(this.row.state.o) }; let end = 0;
    const show = () => { b.title = `📬 Word ${n + 1} of 5 · ${clock((end || Date.now()) - t0)}`; this.o.title(); }; show(); clearInterval(this.tick); this.tick = setInterval(show, 1000);
    b.guess = (tries, s) => { if (s.over) { end = Date.now(); clearInterval(this.tick); show(); } this.save({ p_id: id, p_n: n, p_tries: [...tries], p_ms: Math.max(1, (end || Date.now()) - t0) }); };
    b.done = async (s) => { this.view = 'game'; this.busy = true; this.draw(); await this.saving; this.busy = false; if (this.view === 'game') this.draw(); if (n === E.ROUNDS - 1 && !this.err) { this.L.notifyMove(id); if (this.row?.id === id && this.row.status === 'done' && this.L.M.matchOf(this.row)) this.newRound(this.row).then(() => this.pull()).catch(() => {}); } };   // 🔁 both finished: the next 5 words
    this.o.open(b); window.jgUsage?.way?.('duel');
  }
  // One at a time, in order. A guess that can't be sent is tried again for as long as the page is open; the next one carries it too.
  save(args) {
    this.saving = (this.saving || Promise.resolve()).then(async () => {
      for (let i = 0; ; i++) {
        try { const d = await this.rpc(args); if (this.row?.id === args.p_id) this.got(d); this.err = ''; return; }
        catch (e) { if (i > 4 && args.p_tries.length < E.TRIES && args.p_tries[args.p_tries.length - 1] !== this.row?.state.w[args.p_n]) return; this.err = `Your guesses haven’t been sent yet. ${e.message}`; if (this.view === 'game') this.draw(); await new Promise((ok) => setTimeout(ok, Math.min(15000, 1500 * (i + 1)))); }
      }
    });
    return this.saving;
  }
}
