// 📬 Word Shake challenges: two friends get the same grids and play whenever they like, even at the same time. Until both have
// finished every round, each only sees how many rounds the other has finished: the words stay in the database (word_shake_duel()
// in supabase/word_shake_duel.sql, which also works out who won). The clock is real time: it starts when you tap Start and goes on
// if you leave. Words are saved as you find them, and kept on the device until the database has them.
// game.js shows these screens (html() while its ui is 'duel') and plays a round (o.play).
// 🔁 Since Dec 31, 2026 a challenge is a match that keeps going (pinochle/js/match.js): each set of letters is one round, saved by
// itself with state.match, and new letters are ready as soon as both have finished. Either player can 🏁 End the match.
const E = window.WordShakeEngine;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEPT = 'wordShake.duel.v1', HEAD = '<h3>📬 Challenge a friend</h3><p class="soft">You both get the <b>same letters</b>. Play whenever you can, then see who found the most! New letters come next, and the match keeps going as long as you both play.</p>';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// How long the letters shake before a round's clock starts (startRound() in engine.js)
export const SHAKE = 3500;

export class Duels {
  // o: { show(on), changed(), inMenu(), play(round), review(row, k, n), settings(cfg), summary(cfg), cfg(), ready(cfg), grids(cfg), signIn(), me(), name(), sb }
  constructor(o) {
    this.o = o; this.games = null; this.row = null; this.mine = []; this.err = ''; this.view = ''; this.busy = false; this.push = 'off'; this.pick = null; this.cfg = null; this.now = null; this.skew = 0;
    this.asked = new URLSearchParams(location.search).get('g');
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b && !b.disabled) this.tap(b.dataset.d, b.dataset.v); });
    addEventListener('pagehide', () => this.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }
  async lib() { return (this.L ||= await Promise.all([import('../pinochle/js/async.js'), import('../pinochle/js/avatar.js'), import('../pinochle/js/rivals.js'), import('../pinochle/js/guest.js'), import('../pinochle/js/match.js')]).then(([a, v, r, gu, M]) => { this.rv = new r.Rivals('word-shake', () => (this.view ? this.draw() : this.o.inMenu() && this.o.changed())); return { ...a, ...v, ...r, ...gu, M }; })); }
  seat(g = this.row) { return g.players.findIndex((p) => p.id === this.o.me()); }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  rounds(g = this.row) { return g.state.grids.length; }
  face(id) { return `<span class="av">${this.L?.avatarHTML(id, '🙂') || '🙂'}</span>`; }
  async rpc(args) {
    const { data, error } = await this.o.sb.rpc('word_shake_duel', args); if (!error) return data;
    throw new Error(/fetch|network|load failed/i.test(error.message) ? 'Couldn’t reach the games server. Check your internet and try again.' : /could not find|schema cache/i.test(error.message) ? 'Challenges aren’t switched on yet.' : error.message);
  }

  // ---- the box on the start screen
  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges with each friend's record, and New challenge
  card() {
    if (!this.o.me()) return `<div class="acct">${HEAD}<button class="btn gray small" data-d="sign">🔑 Sign in to challenge a friend</button></div>`;
    const M = this.L?.M, me = this.o.me(), L0 = (this.games || []).filter((g) => g.state?.grids), L = M ? M.matchRows(L0).filter((g) => !M.matchOf(g) || M.inBox(g)) : L0, left = (g) => this.rounds(g) - (g.state.c?.[this.seat(g)] || 0), open = L.filter((g) => g.status === 'active');
    const items = this.L ? [...open.filter(left), ...open.filter((g) => !left(g)), ...L.filter((g) => g.status === 'done' && M.matchOf(g)), ...this.L.recent(L.filter((g) => !M.matchOf(g)))].map((g) => {
      const t = this.them(g), k = this.seat(g), done = g.status === 'done', my = !done && left(g), tie = g.winners?.length > 1, won = g.winners?.includes(me), n = this.rounds(g), pts = g.state.pts;
      if (M.matchOf(g)) { const x = M.tally(g), sc = x.n ? ` · ${x.w[k]}–${x.w[1 - k]} so far` : '';   // 🔁 a match's newest round
        return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? M.matchGo(g, me) : my ? '▶️ Play' : '⏳ Waiting', rec: this.L.rowRecord(this.rv, t),
          note: done ? M.matchNote(g, k, me) : `Round ${x.n + 1} · ${my ? (g.state.c?.[1 - k] ? 'They’ve played. Your turn' : 'Your turn') : 'You’ve played. Their turn'}${sc}` }; }
      return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', rec: this.L.rowRecord(this.rv, t),
        note: done ? `${tie ? '🤝 Tie' : won ? '🏆 You won' : `${esc(t.name)} won`}${pts ? ` ${pts[k]}–${pts[1 - k]}` : ''}` : n === 1 ? (my ? (g.state.c?.[1 - k] ? 'They’ve played. Can you beat them?' : 'Same letters, any time') : 'You’ve played. Their turn') : `You: ${n - left(g)} of ${n} · Them: ${g.state.c?.[1 - k] || 0} of ${n}` };
    }) : [];
    this.L?.wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = !this.L || this.games == null || this.L.veteran(this.games, this.rv);
    return `<div class="acct">${old ? '<h3>📬 Challenges</h3>' : HEAD}${this.err ? `<p class="note">${esc(this.err)}</p>` : ''}${this.L ? this.L.challengesHTML(items, { attr: 'd', face: (id) => this.L.avatarHTML(id, '🙂') }) + this.L.linkRowsHTML(this.links, 'd') : ''}<button class="btn small ${open.some(left) ? 'gray' : 'go'}" data-d="new">📬 New challenge</button></div>`;
  }
  // Is there a challenge I still have to play?
  waiting() { return !!this.o.me() && (this.games || []).some((g) => g.status === 'active' && g.state?.grids && (g.state.c?.[this.seat(g)] || 0) < this.rounds(g)); }
  async pull() { if (!this.o.me()) return; try { const L = await this.lib(); [this.games, this.links] = await Promise.all([L.listGames('word-shake'), L.myLinks('word-shake')]); this.err = ''; } catch (e) { this.err = e.message; }
    const key = JSON.stringify([this.games, this.links, this.err]); if (key === this.pulled) return; this.pulled = key;   // 🖐️ redraw only when something changed, so a tap isn't lost
    if (this.o.inMenu()) this.o.changed(); }
  async start() {
    if (this.asked) { this.link(); if (!this.o.me()) return; }
    if (!this.o.me()) return;
    await this.lib(); this.stopList ||= this.L.watchGames(() => (this.view === 'game' ? this.look() : this.o.inMenu() && this.pull()), null, { live: false });   // checks now and then: no live connection needed
    this.rv.load(); await this.pull();
    const who = new URLSearchParams(location.search).get('challenge'); if (who) { history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile
  }
  link() { const id = this.asked; if (!id) return; if (this.o.me()) { this.asked = null; this.openGame(id); } else if (!this.told) { this.told = true; this.o.signIn('A friend sent you a challenge. Sign in to play it.'); } }

  // ---- its screens
  draw() { this.o.show(true); }
  toTop() { document.getElementById('modal').scrollTop = 0; }
  shut() { this.view = ''; this.row = null; if (/[?&]g=/.test(location.search) && !this.asked) history.replaceState(null, '', location.pathname); }
  leave() { this.shut(); this.o.show(false); this.pull(); }
  html() {
    const err = this.err ? `<p class="note" role="alert">${esc(this.err)}</p>` : '';
    return this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${this.L.linkSentHTML(this.url, this.said, 'd')}<div class="row"><button class="btn gray" data-d="close">☰ Back</button></div>` : this.row ? this.gameHTML(err) : `<h2>📬 Challenge</h2>${err || '<p>⏳ One moment…</p>'}<div class="row"><button class="btn gray" data-d="close">☰ Back</button></div>`;
  }
  newHTML(err) {
    const P = this.people; if (P) this.L.wantAvatars(P.map((p) => p.id));
    const who = !P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="drow ${this.pick === p.id ? 'hot' : ''}" data-d="who" data-v="${esc(p.id)}" aria-pressed="${this.pick === p.id}">${this.face(p.id)}<span>${esc(p.name)}${this.rv?.ready ? this.L.rivalHTML(this.rv.get(p.id), p.name) : ''}</span><b>${this.pick === p.id ? '✅' : ''}</b></button>`).join('') : '<p>You don’t have any friends here yet. <a href="../#friends">👥 Add one</a> by their username, or send a link.</p>';
    return `<h2>📬 New challenge</h2>${err}<h3>Who gets the same letters as you?</h3>${who}${P ? this.L.linkPickHTML(this.pick === 'link', 'd') + this.o.settings(this.cfg) + this.L.limitHTML(this.L.LIMIT, 'd') : ''}
      <div class="row sticky"><button class="btn gray" data-d="close">↩️ Back</button>${P ? `<button class="btn go" data-d="create" ${this.pick && !this.busy ? '' : 'disabled'}>${this.busy ? '⏳ Shaking…' : this.pick === 'link' ? '🔗 Make the link' : '📬 Send'}</button>` : ''}</div>`;
  }
  gameHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), n = esc(them.name), R = this.rounds(), over = g.status === 'done', fin = this.mine.filter((x) => x.d).length, mid = this.mine.length > fin, theirs = st.c?.[1 - k] || 0, unsent = mid && !!this.kept(g.id, fin).d, won = g.winners?.includes(this.o.me()), tie = g.winners?.length > 1;
    this.L.wantAvatars(g.players.map((p) => p.id));
    const M = this.L.M.matchOf(g) ? this.L.M : null, N = M ? (+st.match.n || 0) + 1 : 0, stop = M ? M.ended(g) : null;   // 🔁 a round of a match
    const later = M && (this.games || []).filter((x) => M.matchOf(x)?.id === st.match.id && +M.matchOf(x).n > +st.match.n).sort((a, b) => +M.matchOf(b).n - +M.matchOf(a).n)[0];
    let head, body, rows = '';
    if (over && st.r) {
      const G = E.replay(st, g.players.map((p) => p.name), 0);
      head = M ? (tie ? `🤝 Round ${N} is a tie!` : won ? `🎉 You won round ${N}!` : `${n} won round ${N}`) : tie ? '🤝 It’s a tie!' : won ? '🏆 You won!' : `${n} won this time`; body = '';
      rows = G.map((x, i) => `<button class="drow" data-d="see" data-v="${i}"><span>${R > 1 ? `Round ${i + 1}` : 'Everyone’s words'}<small>You: ${plural(st.r[i][k].length, 'word')} · ${n}: ${plural(st.r[i][1 - k].length, 'word')}</small></span><b>${R > 1 ? `${x.last.roundPts[k]}–${x.last.roundPts[1 - k]} ` : ''}👀 See</b></button>`).join('');
    } else if (over && M && M.dropped(g)) { head = '🏁 Match over'; body = `<p>${M.stoppedText(g, k, them.name)}</p>`; }
    else if (over) { head = M ? (won ? `⏰ Round ${N} goes to you` : `⏰ Round ${N} goes to ${n}`) : won ? '🏆 You win!' : `${n} wins`; body = `<p>${this.L.lateText(st, k, them.name) || `${st.quit === k ? 'You' : n} ended the challenge.`}</p>`; }
    else if (fin === R) { head = '✅ You’re done!'; body = `<p>Now it’s up to ${n}. We’ll show who won, and everyone’s words, as soon as they finish.</p>`; }
    else if (unsent) { head = '📤 Sending your words…'; body = '<p>That round is finished. We’ll keep trying to send it.</p>'; }
    else {
      head = R > 1 ? `${M ? `Round ${N}: letters` : 'Round'} ${fin + 1} of ${R}` : M ? `Round ${N}` : `You and ${n}`;
      body = `<p>${theirs ? (R > 1 ? `${n} has finished <b>${theirs} of ${R}</b> on the same letters. ` : `${n} has already played these letters. Can you beat them? `) : ''}${mid ? '<b>Your clock is running!</b>' : 'The clock starts when you tap Start and <b>keeps going</b> if you leave, so pick a good time.'}</p>`;
    }
    if (!over && g.deadline) body += `<p>⏰ ${this.L.timeLeft(g)} to play${fin === R ? ` for ${n}` : ''}.</p>`;
    if (M) body += (over && stop != null && !M.dropped(g) ? `<p>${M.stoppedText(g, k, them.name)}</p>` : '') + M.matchHTML(g, k, them.name);
    body += this.L.guestNote();
    if (over) { if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv?.load(); } if (this.rv?.ready) body += this.L.rivalBox(this.rv.get(them.id), them.name, 'All-time in Word Shake'); }   // ⚔️ with this one counted
    if (!over) rows = this.mine.filter((x) => x.d).map((x, i) => `<div class="drow"><span>${R > 1 ? `Round ${i + 1}` : 'Your words'}<small>Up to ${plural(x.w.reduce((a, w) => a + E.points(w), 0) * (st.cfg.same === 'double' ? 2 : 1), 'point')}, depending on what ${n} finds</small></span><b>${plural(x.w.length, 'word')}</b></div>`).join('');
    return `<h2>${head}</h2>${err}<div class="dvs"><div>${this.face(this.o.me())}You</div><strong>${over && st.pts ? `${st.pts[k]}–${st.pts[1 - k]}` : 'vs'}</strong>${this.L.themLink(them, this.face(them.id))}</div>${body}
      ${!over && fin < R ? `<div class="row"><button class="btn go" data-d="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : unsent ? '🔄 Try again' : mid ? '▶️ Keep going' : '▶️ Start'}</button></div>` : ''}${rows ? `<div style="margin-top:12px">${rows}</div>` : ''}
      ${over && M && stop == null ? `<div class="row">${later ? `<button class="btn go" data-d="open" data-v="${esc(later.id)}">▶️ On to round ${+M.matchOf(later).n + 1}</button>` : `<button class="btn go" data-d="next" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ Shaking…' : `▶️ Play round ${N + 1}`}</button>`}</div>` : over ? `<div class="row"><button class="btn go" data-d="again">🔁 ${M ? `Start a new match with ${n}` : `Challenge ${n} again`}</button></div>` : this.o.summary(st.cfg)}
      <div class="row">${!over && fin === R && ['off', 'install'].includes(this.push) ? '<button class="btn small" data-d="bell">🔔 Tell me when they finish</button>' : ''}<button class="btn gray small" data-d="close">☰ Back</button>${M ? (stop == null && !later && !this.ending ? '<button class="btn gray small" data-d="quit">🏁 End the match</button>' : '') : over ? '<button class="btn gray small" data-d="hide">🗑️ Take off my list</button>' : this.ending ? '' : '<button class="btn gray small" data-d="quit">🏳️ End the challenge</button>'}</div>
      ${this.ending && M ? `<p><b>${M.END_ASK}</b></p><div class="row"><button class="btn gray small" data-d="keep">↩️ Keep playing</button><button class="btn red small" data-d="end2">🏁 Yes, end it</button></div>` : this.ending && !over ? '<p><b>End it? Your friend wins.</b></p><div class="row"><button class="btn gray small" data-d="keep">↩️ Keep playing</button><button class="btn red small" data-d="quit2">🏳️ Yes, end it</button></div>' : ''}`;
  }

  // ---- what the buttons do
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message || String(e); return null; } finally { this.busy = false; if (this.view) this.draw(); } }
  got(d) { this.row = d.game; this.mine = d.mine; this.skew = Date.now() - d.now; }
  async tap(a, v) {
    if (a === 'sign') return this.o.signIn('Challenges need an account, so your friend can find you.');
    if (a === 'open') return this.openGame(v);
    if (a === 'close') return this.leave();
    if (a === 'new' || a === 'again') {
      const old = a === 'again' ? this.row : null; if (old) { this.pick = this.them(old).id; this.cfg = { ...this.o.cfg(), ...old.state.cfg }; } else { this.cfg ||= { ...this.o.cfg(), rounds: 1 }; }
      this.shut(); this.err = ''; this.people = null; this.view = 'new'; this.draw(); this.toTop();
      try { await this.lib(); this.rv.load(); this.people = await (await this.lib()).friendPeople(); if (!this.people.some((p) => p.id === this.pick)) this.pick = this.people.length === 1 ? this.people[0].id : null; } catch (e) { this.people = []; this.err = e.message; }
      if (this.view === 'new') this.draw(); return;
    }
    if (a === 'who') { this.pick = v; this.draw(); return; }
    if (a === 'limit') { this.L.setLimit(+v); this.L.LIMIT = +v; this.draw(); return; }
    if (a === 'share') { this.said = this.L.sharedSaid(await this.L.shareLink(this.url, `🔠 ${this.o.name()} challenged you to Word Shake!`)); this.draw(); return; }
    if (a === 'relink') { await this.L.shareLink(this.L.linkFor(v), `🔠 ${this.o.name()} challenged you to Word Shake!`); return; }
    if (a === 'unlink') { await this.L.cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'end2') { this.ending = false; await this.work(async () => { await this.L.M.endMatch(this.row); const d = await this.rpc({ p_id: this.row.id }); this.got(d); }); this.pull(); return; }
    if (a === 'next') return this.next();
    if (a === 'create' && this.pick !== 'link') { const cur = this.L.M.matchWith((this.games || []).filter((g) => g.state?.grids), this.pick); if (cur) { this.pick = null; if (cur.status === 'active') return this.openGame(cur.id); this.row = cur; return this.next(E.cleanCfg(this.cfg)); } }   // 🔁 a match with them already
    if (a === 'create') {
      const c = E.cleanCfg(this.cfg), cfg = { size: c.size, time: c.time, rounds: 1, minLen: c.minLen, words: c.words, same: c.same }, me = this.o.me(), to = this.pick;   // 🔁 a match round is one grid
      if (to === 'link') {   // 🔗 whoever opens it gets the same letters
        const url = await this.work(async () => this.L.makeLink({ game: 'word-shake', label: '🔠 Word Shake', state: { v: 1, cfg, grids: await this.o.grids(cfg), c: [0, 0], match: this.L.M.newMatch() }, summary: `${this.o.name()} challenged you to the same letters.` }));
        if (url) { this.url = url; this.said = ''; this.pick = null; this.view = 'sent'; this.draw(); this.toTop(); } return;
      }
      const row = await this.work(async () => { const grids = await this.o.grids(cfg); return this.L.createGame({ game: 'word-shake', label: '🔠 Word Shake', players: [me, to], turn: to, state: { v: 1, cfg, grids, c: [0, 0], match: this.L.M.newMatch() }, summary: `${this.o.name()} challenged you to the same letters.` }); });
      if (row) await this.openGame(row.id); return;
    }
    if (a === 'play') return this.kept(this.row.id, this.mine.filter((x) => x.d).length).d ? this.openGame(this.row.id) : this.play();
    if (a === 'see') return this.o.review(this.row, this.seat(), +v);
    if (a === 'bell') { try { this.push = await this.L.notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; await this.L.hideGame(id).catch(() => {}); return this.leave(); }
    if (a === 'quit') { this.ending = true; this.draw(); return; }
    if (a === 'keep') { this.ending = false; this.draw(); return; }
    if (a === 'quit2') await this.work(async () => { const d = await this.rpc({ p_id: this.row.id }); this.got(d); this.ending = false; if (d.game.status !== 'active') return; this.row = await this.L.makeMove(d.game, { state: { ...d.game.state, quit: this.seat() }, done: true, winners: [this.them().id], resign: true, summary: `${this.o.name()} ended the challenge.` }); });
  }
  async openGame(id) {
    this.err = ''; this.row = null; this.ending = false; this.view = 'game'; this.draw(); this.toTop();
    try {
      await this.lib(); let d = await this.rpc({ p_id: id }); if (this.view !== 'game') return; this.got(d); history.replaceState(null, '', `${location.pathname}?g=${id}`);
      // a round whose time ran out while I was away (or that I finished without internet) is over now
      const n = this.mine.filter((x) => x.d).length, x = this.mine[n], kept = this.kept(id, n);
      if (x && d.game.status === 'active' && (kept.d || this.endsAt(x) <= Date.now())) { d = await this.rpc({ p_id: id, p_n: n, p_words: this.union(x.w, kept.w), p_done: true }); this.keep(id, n, null); this.got(d); this.tell(n); }
      this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {});
    } catch (e) { this.err = e.message; }
    if (this.view === 'game') this.draw();
  }
  async look() { const r = this.row; if (!r || this.busy) return; try { const d = await this.rpc({ p_id: r.id }); if (this.view === 'game' && this.row?.id === r.id && !this.busy && d.game.version > this.row.version) { this.got(d); this.draw(); } } catch (e) { /* later */ } }
  tell(n) { if (n !== this.rounds() - 1) return; this.L.notifyMove(this.row.id); if (this.row.status === 'done' && this.L.M.matchOf(this.row)) this.newRound(this.row).then(() => this.pull()).catch(() => {}); }   // 🔁 both finished: new letters
  // 🔁 The next round of this match (this.row is its newest round, finished): new letters with the same choices (or new ones), for both
  async next(c) {
    const g = this.row, M = this.L.M; if (!g || g.status !== 'done' || M.ended(g) != null) return;
    const later = (this.games || []).find((x) => M.matchOf(x)?.id === g.state.match.id && +M.matchOf(x).n > +g.state.match.n);
    const row = later || await this.work(() => this.newRound(g, c)); if (row) await this.openGame(row.id);
  }
  async newRound(g, c) {
    const M = this.L.M, cfg = c ? { size: c.size, time: c.time, rounds: 1, minLen: c.minLen, words: c.words, same: c.same } : { ...g.state.cfg, rounds: 1 };   // a match's rounds have one grid (a challenge made best-of before has more)
    return M.nextRound(g, { game: 'word-shake', label: '🔠 Word Shake', turn: this.them(g).id, state: { v: 1, cfg, grids: await this.o.grids(cfg), c: [0, 0] }, summary: `Round ${M.tally(g).n + 1}: new letters are ready.` });
  }

  // ---- a round
  endsAt(x) { return x.s + this.skew + SHAKE + this.row.state.cfg.time * 1000; }
  union(a, b) { return [...new Set([...a, ...(b || [])])]; }
  // Words the database may not have yet: { '<challenge>.<round>': { w: [words], d: finished } }
  kept(id, n) { let m = this.mem; try { m = JSON.parse(localStorage.getItem(KEPT)) || m; } catch (e) { /* */ } return m?.[`${id}.${n}`] || { w: [] }; }
  keep(id, n, x) { let m = this.mem || {}; try { m = JSON.parse(localStorage.getItem(KEPT)) || m; } catch (e) { /* */ } if (x) m[`${id}.${n}`] = x; else delete m[`${id}.${n}`]; this.mem = m; try { localStorage.setItem(KEPT, JSON.stringify(m)); } catch (e) { /* private mode */ } }
  // The start goes to the database first (that's when the clock starts), then the letters show
  async play() {
    const n = this.mine.filter((x) => x.d).length, d = await this.work(async () => { await this.o.ready(this.row.state.cfg); return this.rpc({ p_id: this.row.id, p_n: n }); }); if (!d) return;   // the word list first, so loading it doesn't use up time
    this.got(d);
    const x = this.mine[n]; if (!x || x.d || d.game.status !== 'active') { this.draw(); return; }
    if (this.endsAt(x) <= Date.now()) { this.openGame(this.row.id); return; }
    this.view = ''; this.ending = false; this.now = { id: this.row.id, n, w: this.union(x.w, this.kept(this.row.id, n).w), sent: x.w.length };
    this.o.play({ row: this.row, k: this.seat(), n, words: [...this.now.w], goAt: x.s + this.skew + SHAKE, endsAt: this.endsAt(x) });
  }
  // game.js calls this for every new word. They go to the database together, a few seconds later.
  found(words) { const p = this.now; if (!p) return; p.w = [...words]; this.keep(p.id, p.n, { w: p.w }); clearTimeout(this.ft); this.ft = setTimeout(() => this.flush(), 5000); }
  flush() { const p = this.now; clearTimeout(this.ft); if (!p || p.w.length === p.sent) return; const c = p.w.length; this.rpc({ p_id: p.id, p_n: p.n, p_words: p.w }).then(() => { p.sent = c; }).catch(() => { /* finish() or the next word sends them */ }); }
  // ☰: back to the challenge, with the clock still running
  away() { this.flush(); const p = this.now; this.now = null; if (p) this.openGame(p.id); }
  async finish(words) {
    const p = this.now; if (!p) return; this.now = null; clearTimeout(this.ft); this.keep(p.id, p.n, { w: [...words], d: true });
    this.view = 'game'; await this.work(async () => { const d = await this.rpc({ p_id: p.id, p_n: p.n, p_words: [...words], p_done: true }); this.keep(p.id, p.n, null); if (this.row?.id === p.id) { this.got(d); this.tell(p.n); } });
    if (this.err && this.row?.id === p.id && this.view === 'game') { this.err = `Your words are safe on this device, but they haven’t been sent yet. ${this.err}`; this.draw(); clearTimeout(this.rt); this.rt = setTimeout(() => { if (this.view === 'game' && this.row?.id === p.id) this.openGame(p.id); }, 10000); }
  }
}
