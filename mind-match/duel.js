// 📬 Mind Match challenges: two friends play a think-alike game taking turns, so they never have to be on at the same time.
// A team game: you both try to pick the same pictures, and your points together are the score to beat next time.
//   Seat 0 chooses the 1st word and picks 3 pictures for it. Then seat 1 picks 3 for that word (and sees how you matched),
//   chooses the 2nd word and picks for it, and so on for 5 words. Same scoring as the live game with the same spot bonus on.
// The pictures for a word nobody has answered yet stay in the database (mind_match_duel() in supabase/mind_match_duel.sql),
// never in the game's state, so the other player can't see them before picking.
// It's a row of jg_async_games (pinochle/js/async.js): the 📬 box, ⏰ time limits, 🔗 links and 👤 guests all come from there.
const E = window.MindMatchEngine;
const CARDS = window.MM_CARDS;
const CARD = new Map(CARDS.map((c) => [c.id, c]));
const GAME = 'mind-match', LABEL = '🧠 Mind Match', WORDS = 5, PICKS = 3;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HEAD = '<h3>📬 Challenge a friend</h3><p class="soft">Take turns, whenever you like. Choose a word and pick 3 pictures, then your friend tries to pick the same ones. 5 words: how many can you match together?</p>';
const MAX = WORDS * PICKS * 2;   // every picture matched, each in the same spot

const CSS = `#duel{position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;background:linear-gradient(160deg,#2b1b5a,#1b1140);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#duel[hidden]{display:none}
#duel .mmd-top{display:flex;align-items:center;gap:8px;padding:8px 12px}
#duel .mmd-top b{flex:1;text-align:center;font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#duel .mmd-body{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 12px 16px}
#duel .mmd-card{max-width:640px;margin:0 auto;text-align:center}
#duel .mmd-card h2{margin:6px 0 10px;font-size:28px}
#duel .mmd-card p{margin:8px 0;font-size:18px}
#duel .err{color:#ffa8a8;font-weight:700}
#duel .wide{display:block;width:100%;min-height:60px;margin:10px 0 0;font-size:20px;font-weight:800;border-radius:16px;background:#6a5ea8;box-shadow:0 5px 0 #4a3f85;color:#fff}
#duel .wide.go{background:#2bb673;box-shadow:0 5px 0 #1d7f50}
#duel .wide:active:not(:disabled){transform:translateY(4px);box-shadow:0 1px 0 rgba(0,0,0,.3)}
#duel .vs{display:flex;align-items:center;justify-content:center;gap:14px;margin:6px 0 10px;font-weight:800;font-size:18px}
#duel .vs>div,#duel .vs>a{display:flex;flex-direction:column;align-items:center;gap:4px;color:inherit}
#duel .vs .av,.duelbox .av,#duel .row .av{width:48px;height:48px;border-radius:50%;overflow:hidden;background:#fff;display:inline-grid;place-items:center;font-size:28px;flex:none}
#duel .av svg,#duel .av img{width:100%;height:100%}
#duel .score{display:inline-block;background:#ffd43b;color:#2b1b5a;border-radius:16px;padding:6px 16px;font-weight:900;font-size:22px;margin:4px 0}
#duel .rnd{background:rgba(0,0,0,.22);border-radius:16px;padding:8px 10px;margin:10px 0;text-align:left}
#duel .rnd .hd{display:flex;align-items:center;gap:8px;font-weight:800;font-size:18px;flex-wrap:wrap}
#duel .rnd .hd .pts{margin-left:auto;background:#ffd43b;color:#2b1b5a;border-radius:10px;padding:2px 10px;font-weight:900}
#duel .rnd .hd small{font-weight:600;opacity:.8;font-size:15px}
#duel .who{display:flex;align-items:center;gap:8px;margin:6px 0}
#duel .who>span{width:64px;flex:none;font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#duel .who .cards{display:flex;gap:6px;flex:1;min-width:0}
#duel .who .pc{flex:0 1 84px;min-width:0;border-width:3px;cursor:default}
#duel .who .pc .n{width:24px;height:24px;font-size:14px}
#duel .row{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;margin-top:8px;padding:8px 12px;border-radius:16px;background:rgba(255,255,255,.1);color:#fff;font-weight:700;font-size:19px;text-align:left}
#duel .row>span:nth-child(2){flex:1;min-width:0}
#duel .row small{display:block;font-weight:500;font-size:15px;opacity:.85}
#duel .words{display:grid;gap:10px;margin:12px 0}
#duel .words button{min-height:72px;border-radius:18px;background:#ffd43b;color:#2b1b5a;font-size:28px;font-weight:900;box-shadow:0 5px 0 #c99a00}
#duel .words button:active{transform:translateY(4px);box-shadow:0 1px 0 #c99a00}
#duel .mmd-word{display:flex;justify-content:center;padding:0 12px 6px}
#duel .mmd-word .topic small{font-size:15px}
#duel .mmd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--cw),1fr));gap:10px;max-width:1400px;margin:0 auto}
#duel .mmd-tray{display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 12px 12px;background:rgba(0,0,0,.25);flex-wrap:wrap}
#duel .mmd-tray .slots{display:flex;gap:8px}
#duel .mmd-tray .pc{width:calc(var(--cw)*.72)}
#duel .mmd-tray .msg{font-weight:800;font-size:18px;text-align:center;max-width:320px}
.duelbox{background:rgba(255,255,255,.08);border-radius:16px;padding:10px 12px;margin:12px 0;text-align:left}
.duelbox h3{margin:4px 0 6px;text-align:center}.duelbox p{font-size:16px!important;text-align:center}
.duelbox .jgch-row{color:#fff}.duelbox .jgch-row.hot{color:#2b2540}
.duelbox .jgch-link{color:#fff}.duelbox .jgch-link.on{color:#2b2540}`;

export class Duels {
  // o: { me(): my account id, myName(), signIn(why), inMenu(), held(): a press-and-hold just showed a picture big, toast(t) }
  constructor(o) {
    this.o = o; this.games = null; this.links = []; this.row = null; this.mine = null; this.err = ''; this.view = ''; this.busy = false; this.push = 'off';
    this.sel = []; this.offer = []; this.asked = new URLSearchParams(location.search).get('g');
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    this.el = document.createElement('div'); this.el.id = 'duel'; this.el.hidden = true; document.body.append(this.el);
    // capture: before game.js's own click handler, which forgets the press-and-hold
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-mmd]'); if (!b || b.disabled) return; if (this.o.held()) return; e.stopPropagation(); this.tap(b.dataset.mmd, b.dataset.v); }, true);
  }
  // async.js, avatar.js, rivals.js and guest.js load only for someone signed in (the game still opens offline)
  async lib() {
    return (this.L ||= await Promise.all([import('../pinochle/js/async.js'), import('../pinochle/js/avatar.js'), import('../pinochle/js/rivals.js'), import('../pinochle/js/guest.js')])
      .then(([a, v, r, gu]) => { v.onAvatars(() => this.redraw()); return { ...a, ...v, ...r, ...gu }; }));
  }
  seat(g = this.row) { return g.players.findIndex((p) => p.id === this.o.me()); }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  face(id) { return `<span class="av">${this.L?.avatarHTML(id, '🙂') || '🙂'}</span>`; }
  async rpc(args) {
    const { supabaseClient: sb } = await import('../pinochle/js/account.js');
    const { data, error } = await sb.rpc('mind_match_duel', args);
    if (error) throw new Error(/fetch|network/i.test(error.message) ? 'Couldn’t reach the games server. Check your internet and try again.' : /Could not find the function|does not exist|schema cache/i.test(error.message) ? 'Mind Match challenges aren’t switched on yet.' : error.message);
    return data;
  }
  // Where a game stands for me: 'answer' (pick for their word), 'word' (choose the next word), 'wait' or 'done'
  step(g = this.row) {
    if (g.status !== 'active') return 'done';
    if (g.turn !== this.o.me()) return 'wait';
    return g.state.w.length > g.state.r.length ? 'answer' : 'word';
  }
  // My best score together with this friend (whole challenges only)
  best(themId, skip) {
    const n = (this.games || []).filter((g) => g.id !== skip && g.status === 'done' && g.state?.v === 1 && g.state.quit == null && !g.state.late && g.state.r?.length === (g.state.n || WORDS) && g.players.some((p) => p.id === themId)).map((g) => +g.state.sc || 0);
    return n.length ? Math.max(...n) : null;
  }

  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges, and New challenge
  card() {
    if (!this.o.me()) return `${HEAD}${this.why ? `<p class="note">${esc(this.why)}</p>` : ''}<button class="big" data-mmd="sign">🔑 Sign in to challenge a friend</button>`;
    const L = (this.games || []).filter((g) => g.state?.v === 1), open = L.filter((g) => g.status === 'active'), mine = (g) => g.turn === this.o.me();
    const items = this.L ? [...open.filter(mine), ...open.filter((g) => !mine(g)), ...this.L.recent(L)].map((g) => {
      const t = this.them(g), done = g.status === 'done', my = !done && mine(g), st = g.state, b = this.best(t.id);
      const note = done ? (st.late || st.quit != null ? `⏹️ Ended after ${st.r.length} of ${st.n || WORDS} words` : `🤝 ${st.sc} points together`)
        : `Word ${Math.min(st.w.length + (my && st.w.length === st.r.length ? 1 : 0), st.n || WORDS)} of ${st.n || WORDS} · ⭐ ${st.sc || 0} points`;
      return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', note, rec: b != null ? `🏆 Best together: ${b}` : '' };
    }) : [];
    this.L?.wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = !this.L || this.games == null || this.L.veteran(this.games, null);
    return `${old ? '<h3>📬 Challenges</h3>' : HEAD}${this.err && !this.view ? `<p class="err note">${esc(this.err)}</p>` : ''}${this.L ? this.L.challengesHTML(items, { attr: 'mmd', face: (id) => this.L.avatarHTML(id, '🙂') }) + this.L.linkRowsHTML(this.links, 'mmd') : ''}<button class="big" data-mmd="new" style="margin-top:10px">📬 New challenge</button>`;
  }
  redraw() {
    if (this.view) this.draw();
    else if (this.o.inMenu()) { const b = document.getElementById('duels'); if (b) b.innerHTML = this.card(); }
  }
  async pull() {
    try { const L = await this.lib(); [this.games, this.links] = await Promise.all([L.listGames(GAME), L.myLinks(GAME)]); this.err = ''; } catch (e) { this.err = e.message; }
    this.redraw();
  }
  // After signing in (and on every page open while signed in)
  async start() {
    if (!this.o.me()) { this.link(); return; }
    await this.lib();
    this.stop ||= this.L.watchGames(() => (this.view === 'game' ? this.look() : !this.view && this.pull()), null, { live: false });   // checks now and then: no live connection needed
    if (this.asked) this.link(); else await this.pull();
    const who = new URLSearchParams(location.search).get('challenge');
    if (who && this.o.me()) { history.replaceState(null, '', location.pathname); if (who === 'link') this.tap('create', 'link'); else { this.pick = who; this.tap('new'); } }   // from a friend's 👤 profile or the ⚔️ Challenges page
  }
  signedOut() { this.stop?.(); this.stop = null; this.games = null; this.links = []; this.why = ''; this.shut(); }
  link() {
    const id = this.asked; if (!id) return; this.asked = null;
    if (this.o.me()) this.openGame(id);
    else { this.asked = id; if (!this.told) { this.told = true; this.why = 'A friend sent you a challenge! Sign in to play it.'; this.o.signIn(); } }
  }

  // ---- its screens (a layer over the game)
  shut() { this.view = ''; this.row = null; this.el.hidden = true; if (/[?&]g=/.test(location.search) && !this.asked) history.replaceState(null, '', location.pathname); }
  close() { this.shut(); this.pull(); this.o.render(); }
  draw() {
    const err = this.err ? `<p class="err" role="alert">${esc(this.err)}</p>` : '';
    let top = '', body = '', foot = '';
    if (this.view === 'pick') ({ top, body, foot } = this.pickHTML(err));
    else body = `<div class="mmd-card">${this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${this.L.linkSentHTML(this.url, this.said, 'mmd')}<button class="wide" data-mmd="close">↩️ Back</button>`
      : this.view === 'words' ? this.wordsHTML(err) : this.view === 'result' ? this.resultHTML(err) : this.row ? this.gameHTML(err) : `<p>⏳ One moment…</p>${err}<button class="wide" data-mmd="close">↩️ Back</button>`}</div>`;
    const back = this.view === 'pick' || this.view === 'words' ? 'game' : 'close';
    const y = this.el.querySelector('.mmd-body')?.scrollTop || 0, same = this.el.dataset.view === this.view + (this.row?.id || '');
    this.el.innerHTML = `<div class="mmd-top"><button class="icon" data-mmd="${back}" aria-label="Back">☰</button><b>🧠 Mind Match challenge</b><span style="width:52px"></span></div>${top}<div class="mmd-body">${body}</div>${foot}`;
    this.el.dataset.view = this.view + (this.row?.id || '');
    if (same) this.el.querySelector('.mmd-body').scrollTop = y;
    this.el.hidden = false;
  }
  // One picture card (data-z: press and hold to see it big; game.js does that)
  pc(id, { n = 0, cls = '', act = '' } = {}) {
    const c = CARD.get(id); if (!c) return `<div class="pc empty">${n || ''}</div>`;
    return `<div class="pc ${cls}"${act ? ` data-mmd="${act}" data-v="${esc(id)}"` : ''} data-z="${esc(id)}" role="img" aria-label="${esc(c.name)}"><img src="pics/${esc(id)}.jpg" alt="" loading="lazy" draggable="false">${n ? `<span class="n">${n}</span>` : ''}</div>`;
  }
  // A finished word: both players' pictures, matches lit up (gold; green in the same spot from the top)
  roundHTML(i, x, k, them) {
    const a = x.p[k] || [], b = x.p[1 - k] || [], same = new Set(); for (let j = 0; j < a.length && a[j] === b[j]; j++) same.add(a[j]);
    const mark = (id) => (same.has(id) ? 'same' : (a.includes(id) && b.includes(id) ? 'match' : ''));
    const by = i % 2 === k ? 'you chose' : `${esc(them.name)} chose`;
    return `<div class="rnd"><div class="hd">${esc(this.row.state.w[i])} <small>${by}</small><span class="pts">+${x.pts}</span></div>
      <div class="who"><span>You</span><div class="cards">${a.map((id, j) => this.pc(id, { n: j + 1, cls: mark(id) })).join('')}</div></div>
      <div class="who"><span>${esc(them.name)}</span><div class="cards">${b.map((id, j) => this.pc(id, { n: j + 1, cls: mark(id) })).join('')}</div></div></div>`;
  }
  gameHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), n = esc(them.name), step = this.step(), N = st.n || WORDS, b = this.best(them.id, g.id);
    this.L.wantAvatars(g.players.map((p) => p.id));
    const ended = step === 'done' && (st.late || st.quit != null);
    const head = step === 'done' ? (ended ? '⏹️ The challenge ended' : `🤝 ${st.sc} points together!`) : step === 'wait' ? `⏳ ${n}’s turn` : '▶️ Your turn!';
    let p = '';
    if (step === 'done') {
      p = ended ? `<p>${this.L.lateText(st, st.quit, them.name) || `${st.quit === k ? 'You' : n} stopped the challenge.`} ${st.r.length ? `You got ${st.sc || 0} points together in ${st.r.length} word${st.r.length === 1 ? '' : 's'}.` : ''}</p>`
        : `<p>Out of ${st.r.length * PICKS * 2} possible.${b == null ? ' Play again to beat it!' : st.sc > b ? ` 🎉 A new best for you two (it was ${b})!` : st.sc === b ? ' That ties your best together!' : ` Your best together is ${b}.`}</p>`;
    } else {
      p = `<p><span class="score">⭐ ${st.sc || 0} points</span><br>Word ${Math.min(st.r.length + 1, N)} of ${N}${b != null ? ` · 🏆 Best together: ${b}` : ''}</p>`;
      p += step === 'answer' ? `<p>${n} chose a word and picked 3 pictures. Can you pick the same ones?</p>` : step === 'word' ? `<p>${st.w.length ? 'Now you choose' : 'You go first! Choose'} a word for ${n} and pick 3 pictures for it.</p>`
        : `<p>${st.w.length > st.r.length ? `${n} is picking pictures for your word, <b>${esc(st.w.at(-1))}</b>.` : `${n} is choosing a word for you.`} We’ll tell you when it’s your turn.</p>`;
      if (g.deadline) p += `<p class="soft">⏰ ${this.L.timeLeft(g)} for ${step === 'wait' ? n : 'you'} to play.</p>`;
    }
    p += this.L.guestNote();
    const go = step === 'answer' ? `<button class="wide go" data-mmd="answer" ${this.busy ? 'disabled' : ''}>▶️ Pick for “${esc(st.w.at(-1))}”</button>`
      : step === 'word' ? `<button class="wide go" data-mmd="words" ${this.busy ? 'disabled' : ''}>▶️ Choose a word for ${n}</button>`
      : step === 'done' ? `<button class="wide go" data-mmd="create" data-v="${esc(them.id)}" ${this.busy ? 'disabled' : ''}>🔁 Play again with ${n}</button>` : '';
    // the words so far, newest first; my own pictures for a word waiting on them
    let list = st.r.map((x, i) => this.roundHTML(i, x, k, them)).reverse().join('');
    if (st.w.length > st.r.length && g.status === 'active') {
      const w = esc(st.w.at(-1)), me = st.r.length % 2 === k;
      list = `<div class="rnd"><div class="hd">${w} <small>${me ? 'you chose' : `${n} chose`}</small><span class="pts">${me ? '⏳' : '❓'}</span></div>${me && this.mine ? `<div class="who"><span>You</span><div class="cards">${this.mine.map((id, j) => this.pc(id, { n: j + 1 })).join('')}</div></div><p class="soft" style="font-size:15px">${n} can’t see these until they’ve picked too.</p>` : `<p class="soft" style="font-size:15px">${me ? `Waiting for ${n}…` : 'Your turn to pick!'}</p>`}</div>` + list;
    }
    const bell = step === 'wait' && ['off', 'install'].includes(this.push) ? '<button class="wide" data-mmd="bell">🔔 Tell me when it’s my turn</button>' : '';
    return `<h2>${head}</h2>${err}<div class="vs"><div>${this.face(this.o.me())}You</div><strong>&amp;</strong>${this.L.themLink(them, this.face(them.id))}</div>${p}${go}${list}${bell}
      <button class="wide" data-mmd="close">↩️ Back</button>${step === 'done' ? '<button class="wide" data-mmd="hide">🗑️ Take off my list</button>' : '<button class="wide" data-mmd="quit">⏹️ Stop the challenge</button>'}`;
  }
  newHTML(err) {
    const P = this.people && [...this.people].sort((a, b) => (b.id === this.pick) - (a.id === this.pick)); if (P) this.L.wantAvatars(P.map((p) => p.id));
    const best = (id) => { const b = this.best(id); return b != null ? `<small>🏆 Best together: ${b}</small>` : ''; };
    return `<h2>📬 New challenge</h2>${err}${this.L.limitHTML(this.L.LIMIT, 'mmd')}<p>Who do you want to think alike with?</p>${!P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="row" data-mmd="create" data-v="${esc(p.id)}" ${this.busy ? 'disabled' : ''}>${this.face(p.id)}<span>${esc(p.name)}${best(p.id)}</span><b>▶️</b></button>`).join('') : '<p>You don’t have any friends here yet. <a href="../#friends" style="color:#a5d8ff">👥 Add one</a> by their username, or send a link.</p>'}${P ? `<button class="row" data-mmd="create" data-v="link" ${this.busy ? 'disabled' : ''}><span class="av">🔗</span><span>Send a link<small>For someone without an account. They can play as a guest.</small></span><b>🔗</b></button>` : ''}<button class="wide" data-mmd="close">↩️ Back</button>`;
  }
  wordsHTML(err) {
    const them = this.them();
    return `<h2>💬 Choose a word for ${esc(them.name)}</h2>${err}<p>Then pick the 3 pictures that fit it best. ${esc(them.name)} tries to pick the same ones.</p>
      <div class="words">${this.offer.map((w) => `<button data-mmd="word" data-v="${esc(w)}">${esc(w)}</button>`).join('')}</div>
      <button class="wide" data-mmd="reroll">🎲 Other words</button><button class="wide" data-mmd="game">↩️ Back</button>`;
  }
  pickHTML(err) {
    const st = this.row.state, them = esc(this.them().name), word = this.task.word, ans = this.task.kind === 'answer', full = this.sel.length >= PICKS;
    const top = `<div class="mmd-word"><div class="topic">${esc(word)}<small>${ans ? `${them} chose this. Pick what they picked!` : `Your word for ${them}`}</small></div></div>`;
    const body = `${err}<div class="mmd-grid">${st.deck.map((id) => { const i = this.sel.indexOf(id); return this.pc(id, { n: i + 1, cls: i >= 0 ? 'sel' : full ? 'off' : '', act: 'card' }); }).join('')}</div>`;
    const slots = Array.from({ length: PICKS }, (_, i) => (this.sel[i] ? this.pc(this.sel[i], { n: i + 1, act: 'unpick' }) : `<div class="pc empty">${i + 1}</div>`)).join('');
    const foot = `<div class="mmd-tray"><div class="slots">${slots}</div>${!full ? `<div class="msg">${this.sel.length ? `${PICKS - this.sel.length} more…` : 'Tap the best one first!'}</div>` : `<button class="btn go" data-mmd="send" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ Sending…' : ans ? '✅ Lock in' : `📬 Send to ${them}`}</button>`}</div>`;
    return { top, body, foot };
  }
  // A tap while picking changes only the marks and the tray, so the pictures don't flash
  marks() {
    const grid = this.el.querySelector('.mmd-grid'); if (!grid || this.view !== 'pick') { this.draw(); return; }
    const full = this.sel.length >= PICKS;
    for (const el of grid.querySelectorAll('.pc')) {
      const id = el.dataset.v, i = this.sel.indexOf(id), cls = `pc ${i >= 0 ? 'sel' : full ? 'off' : ''}`.trim();
      if (el.className !== cls) el.className = cls;
      let n = el.querySelector('.n');
      if (i >= 0) { if (!n) { n = document.createElement('span'); n.className = 'n'; el.append(n); } n.textContent = i + 1; } else n?.remove();
    }
    const t = document.createElement('div'); t.innerHTML = this.pickHTML('').foot;
    this.el.querySelector('.mmd-tray').replaceWith(t.firstElementChild);
  }
  resultHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), x = st.r.at(-1), i = st.r.length - 1, n = esc(them.name);
    const head = x.pts >= PICKS * 2 ? '🤯 A perfect match!' : x.pts > PICKS ? '🎉 Wow, you think alike!' : x.pts ? `🙌 You matched ${x.pts}!` : '🤔 No matches this time';
    const go = g.status === 'done' ? `<button class="wide go" data-mmd="game">🎉 See how you did</button>` : `<button class="wide go" data-mmd="words">▶️ Now choose a word for ${n}</button>`;
    return `<h2>${head}</h2>${err}<p><span class="score">+${x.pts} · ⭐ ${st.sc} together</span></p>${this.roundHTML(i, x, k, them)}<p class="soft" style="font-size:15px">🟨 Same picture: +1 · 🟩 Same spot from the top: +1 more</p>${go}`;
  }

  // ---- what the buttons do
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message; return null; } finally { this.busy = false; if (this.view) this.draw(); } }
  got(d) { this.row = d.game; this.mine = d.mine || null; }
  newState() {
    const tags = Object.fromEntries(CARDS.map((x) => [x.id, (x.t || '').split(' ')]));
    const S = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], mode: 'duo', picks: PICKS, orderBonus: true, end: { type: 'rounds', value: WORDS }, bank: CARDS.map((x) => x.id), tags });
    return { v: 1, deck: S.deck, pool: S.topicPool, n: WORDS, pc: PICKS, w: [], r: [], sc: 0 };
  }
  reroll() {
    const st = this.row.state, left = st.pool.filter((w) => !st.w.includes(w) && !this.offer.includes(w)), pool = left.length >= 3 ? left : st.pool.filter((w) => !st.w.includes(w));
    this.offer = E.shuffle(pool.slice(), Math.random).slice(0, 3);
  }
  async tap(a, v) {
    const me = () => this.o.myName() || 'Your friend';
    if (a === 'sign') { this.why = this.why || 'Challenges need an account, so your friend can find you. Sign in at the top.'; this.o.signIn(); return; }
    if (a === 'open') { this.openGame(v); return; }
    if (a === 'close') { this.close(); return; }
    if (a === 'game') { this.err = ''; this.view = 'game'; this.draw(); return; }
    if (a === 'new') {
      this.err = ''; this.people = null; this.row = null; this.view = 'new'; this.draw();
      try { const L = await this.lib(); if (this.games == null) this.pull(); this.people = await L.friendPeople(); } catch (e) { this.people = []; this.err = e.message; }
      if (this.view === 'new') this.draw(); return;
    }
    if (a === 'limit') { this.L.setLimit(+v); this.L.LIMIT = +v; this.draw(); return; }
    if (a === 'share') { this.said = this.L.sharedSaid(await this.L.shareLink(this.url, `🧠 ${me()} challenged you to Mind Match!`)); this.draw(); return; }
    if (a === 'relink') { await this.L.shareLink(this.L.linkFor(v), `🧠 ${me()} challenged you to Mind Match!`); return; }
    if (a === 'unlink') { await this.L.cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'create' && v === 'link') {   // 🔗 whoever takes it chooses the first word
      const url = await this.work(() => this.L.makeLink({ game: GAME, label: LABEL, state: this.newState(), summary: `${me()} wants to see if you think alike!` }));
      if (url) { this.url = url; this.said = ''; this.view = 'sent'; this.draw(); } return;
    }
    if (a === 'create') {   // I go first: the game opens on choosing the first word
      const row = await this.work(() => this.L.createGame({ game: GAME, label: LABEL, players: [this.o.me(), v], turn: this.o.me(), state: this.newState(), summary: `${me()} wants to see if you think alike!` }));
      if (row) { window.jgUsage?.start('duel'); this.games = [row, ...(this.games || [])]; this.row = row; this.mine = null; history.replaceState(null, '', `${location.pathname}?g=${row.id}`); this.reroll(); this.view = 'words'; this.draw(); }
      return;
    }
    if (a === 'words') { this.err = ''; this.reroll(); this.view = 'words'; this.draw(); return; }
    if (a === 'reroll') { this.reroll(); this.draw(); return; }
    if (a === 'word') { this.task = { kind: 'word', word: v }; this.sel = []; this.err = ''; this.view = 'pick'; this.draw(); this.el.querySelector('.mmd-body').scrollTop = 0; return; }
    if (a === 'answer') { this.task = { kind: 'answer', word: this.row.state.w.at(-1) }; this.sel = []; this.err = ''; this.view = 'pick'; this.draw(); this.el.querySelector('.mmd-body').scrollTop = 0; return; }
    if (a === 'card') { const i = this.sel.indexOf(v); if (i >= 0) this.sel.splice(i, 1); else if (this.sel.length < PICKS) this.sel.push(v); this.marks(); return; }
    if (a === 'unpick') { this.sel = this.sel.filter((x) => x !== v); this.marks(); return; }
    if (a === 'send') {
      if (this.sel.length !== PICKS) return;
      const id = this.row.id, ans = this.task.kind === 'answer';
      const d = await this.work(() => this.rpc(ans ? { p_id: id, p_answer: this.sel } : { p_id: id, p_word: this.task.word, p_picks: this.sel }));
      if (!d) return;
      this.got(d); this.sel = []; this.games = (this.games || []).map((g) => (g.id === id ? d.game : g));
      if (ans) { this.view = 'result'; if (d.game.status === 'done') this.L.notifyMove(id); }
      else { this.view = 'game'; this.L.notifyMove(id); this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {}); }
      this.draw(); this.el.querySelector('.mmd-body').scrollTop = 0; return;
    }
    if (a === 'bell') { try { this.push = await this.L.notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; await this.L.hideGame(id).catch(() => {}); this.games = (this.games || []).filter((g) => g.id !== id); this.close(); return; }
    if (a === 'quit') { this.el.querySelector('[data-mmd=quit]').outerHTML = '<p style="margin:14px 0 0"><b>Stop it? Your points so far stay, but you can’t add more.</b></p><button class="wide" data-mmd="quit2">⏹️ Yes, stop it</button><button class="wide" data-mmd="game">Keep playing</button>'; return; }
    if (a === 'quit2') {
      await this.work(async () => {
        const d = await this.rpc({ p_id: this.row.id }); this.got(d); if (d.game.status !== 'active') return;
        this.row = await this.L.makeMove(d.game, { state: { ...d.game.state, quit: this.seat() }, done: true, winners: [], resign: true, summary: `${me()} stopped the challenge.` });
      });
      this.view = 'game'; this.draw();
    }
  }
  async openGame(id) {
    this.err = ''; this.row = null; this.view = 'game'; this.draw();
    try {
      await this.lib(); if (this.games == null) this.pull();
      const d = await this.rpc({ p_id: id }); if (this.view !== 'game') return; this.got(d);
      history.replaceState(null, '', `${location.pathname}?g=${id}`);
      this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {});
    } catch (e) { this.err = e.message; }
    if (this.view === 'game') this.draw();
  }
  async look() {
    const r = this.row; if (!r || this.busy) return;
    try { const d = await this.rpc({ p_id: r.id }); if (this.view === 'game' && this.row?.id === r.id && !this.busy && d.game.version > this.row.version) { this.got(d); this.draw(); } } catch (e) { /* later */ }
  }
}
