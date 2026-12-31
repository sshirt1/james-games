// 📬 Secret Agents for two, taking turns: two friends play one board together, each whenever they can (no need to be online at once).
// The rules and the secret maps are in the database (supabase/secret_agents_duel.sql), set up like the two-player board
// game: each player has their own map of the same 25 words with 9 agents and 3 double agents, and 3 agents are on both
// maps. On your turn you guess the cards your partner's clue was about, then give a clue for your own agents. Find all 15
// together before the clues run out (⚡ then one last turn each with no clue). Missions started before Dec 31, 2026 are
// version 1 (state.v): 8 agents each, 1 double agent, 16 in all, and a guess limit. Nobody's device ever gets the
// partner's map before the mission is over. A mission is a row in jg_async_games (pinochle/js/async.js), so the 🔔 Your move
// list, notifications, ⏰ time limits, 🔗 links, 👤 guests and ⚔️ records work for it like for the other challenges.
// game.js puts card() in the start screen's 📬 box; everything else is on this file's own screen (#sad), over the page.
const E = window.SecretAgentsEngine;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const GAME = 'secret-agents', LABEL = '🕵️ Secret Agents';
const CLUES = [[11, '🧸 11', 'easier'], [9, '🎯 9', ''], [7, '🔥 7', 'harder']];
const v2 = (st) => (st.v || 1) >= 2, ALLOF = (st) => (v2(st) ? 15 : 16), clueCount = (c) => (CLUES.some(([v]) => v === +c) ? +c : 9);
const PACKS = [['easy', '🧸 Easy'], ['regular', '🎓 Regular'], ['mix', '🌈 Mix']];
const CFG_KEY = 'secretAgents.duelSetup', RECENT_KEY = 'secretAgents.duelRecent';
const HEAD = '<h3>📬 Take turns with a friend</h3><p class="soft" style="margin:4px 0">Play together, one turn at a time: guess your friend’s clue, then give one back. Find all 15 agents!</p>';
const found = (st, s) => (st.open || []).filter((o) => o && o.k === 'a' && o.s === s).length;
const foundAll = (st) => (st.open || []).filter((o) => o && o.k === 'a').length;
// My agents still hiding (version 1: 8 each, never shared)
const myLeft = (st, map, k) => (v2(st) ? [...map].filter((x, i) => x === 'a' && !st.open?.[i]).length : 8 - found(st, k));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const CSS = `#sad{position:fixed;inset:0;z-index:20;overflow:auto;-webkit-overflow-scrolling:touch;background:linear-gradient(160deg,#3f4f8f 0%,#26315d 45%,#0f1530 100%);padding:calc(10px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(30px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));text-align:center}
#sad[hidden]{display:none}#sad .in{max-width:860px;margin:0 auto}#sad h2{margin:6px 0 8px;font-size:28px}#sad h3{margin:14px 0 6px}#sad p{margin:8px 0;font-size:18px}
.sa-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}.sa-top b{flex:1;font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-top button{min-height:52px;padding:0 14px;background:rgba(255,255,255,.13);font-weight:800;font-size:17px;flex:none}
.sa-vs{display:flex;align-items:center;justify-content:center;gap:14px;margin:4px 0;font-weight:800;font-size:18px}.sa-vs>a,.sa-vs>div{display:flex;align-items:center;gap:8px;color:#fff;text-decoration:none;min-width:0}.sa-vs>a span{text-decoration:underline dotted;text-underline-offset:4px}
.sa-av{flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:26px}.sa-av svg,.sa-av img{width:100%;height:100%}
.sa-count{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin:6px 0}.sa-count span{background:rgba(0,0,0,.25);border-radius:12px;padding:4px 12px;font-weight:800;font-size:16px}
.sa-news{background:rgba(255,255,255,.1);border-radius:16px;padding:8px 12px;margin:8px auto;max-width:640px;font-size:17px;line-height:1.4}
.sa-chip{display:inline-block;border-radius:9px;padding:1px 8px;margin:2px;font-weight:800;font-size:15px;color:#fff}.sa-chip.kg{background:var(--green)}.sa-chip.k1{background:var(--blue)}.sa-chip.kn{background:#8d8066}.sa-chip.kx{background:#111;box-shadow:inset 0 0 0 2px #e64980}
.sa-board{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;max-width:860px;margin:10px auto}
.sa-board .card{height:clamp(54px,calc((100dvh - 470px)/5),100px)}
.sa-board .card.mine{opacity:.45}.sa-board .card .bys{position:absolute;right:4px;bottom:2px;font-size:15px;font-style:normal;line-height:1}.sa-board .card.out{opacity:.5}
.sa-sd{background:linear-gradient(135deg,#f08c00,#e8590c);border-radius:16px;padding:8px 12px;margin:8px auto;max-width:640px;font-weight:800}.sa-board .card[data-sa]{cursor:pointer}.sa-board .card[data-sa]:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(0,0,0,.3)}
.sa-lock{position:sticky;bottom:0;z-index:2;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;padding:10px 0 calc(10px + env(safe-area-inset-bottom));margin:0 -12px;background:linear-gradient(transparent,rgba(15,21,48,.92) 30%)}
.sa-key{display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin:4px 0 8px}.sa-key .lg{font-size:14px}
.sa-row{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;margin-top:8px;padding:8px 12px;border-radius:16px;background:rgba(255,255,255,.1);text-align:left;font-weight:700}.sa-row.on{background:var(--gold);color:var(--dark)}.sa-row>span:nth-child(2){flex:1;min-width:0;overflow-wrap:anywhere}
.sa-form{background:rgba(0,0,0,.2);border-radius:18px;padding:10px;margin:8px auto;max-width:640px}
#saClue{flex:1 1 220px;max-width:380px;min-width:0;font:inherit;font-size:26px;font-weight:900;text-align:center;text-transform:uppercase;padding:8px 12px;border-radius:16px;border:4px solid var(--gold);background:#fff;color:var(--dark);height:64px;-webkit-user-select:text;user-select:text}
#saClue::placeholder{text-transform:none;color:#98a0bd;font-weight:700}
.sa-err{background:#ffe3e3;color:#8a1c1c;border-radius:14px;padding:10px;font-weight:700}
.sa-done{font-size:30px!important;font-weight:900}
.sa-cl{text-align:left;background:rgba(0,0,0,.22);border-radius:14px;border-left:8px solid var(--green);padding:8px 12px;margin:8px 0}.sa-cl.them{border-color:var(--blue)}.sa-cl b{font-size:21px}.sa-cl small{color:var(--muted);margin-left:8px;font-size:15px}
@media (max-width:560px){.sa-board{gap:5px}.sa-board .card{border-radius:9px;border-width:2px}.sa-board .card.peek{border-width:4px}#sad h2{font-size:24px}}`;

export class Pairs {
  // o: { me(), name(), sb, changed() (redraw the start screen), inMenu(), used(id) (count a game for 📈 Usage), toast(t) }
  constructor(o) {
    this.o = o; this.games = null; this.links = null; this.row = null; this.map = ''; this.maps = null; this.err = ''; this.view = ''; this.busy = false;
    this.pick = -1; this.word = ''; this.num = 1; this.who = null; this.people = null; this.push = 'off'; this.ending = false;
    const c = load(CFG_KEY) || {}; this.cfg = { pack: PACKS.some(([v]) => v === c.pack) ? c.pack : 'easy', clues: clueCount(c.clues) };
    this.asked = new URLSearchParams(location.search).get('g');
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    this.el = document.createElement('div'); this.el.id = 'sad'; this.el.hidden = true; document.body.append(this.el);
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-sa]'); if (b && !b.disabled) this.tap(b.dataset.sa, b.dataset.v); });
    document.addEventListener('click', (e) => { const b = e.target.closest('#modal [data-sa]'); if (b && !b.disabled) this.tap(b.dataset.sa, b.dataset.v); });
    this.el.addEventListener('input', (e) => {
      if (e.target.id !== 'saClue') return;
      const raw = e.target.value, w = raw.replace(/\s+/g, '');
      if (/\S\s+\S/.test(raw)) this.o.toast('Just one word! ☝️');
      if (w !== raw) e.target.value = w;
      this.word = w;
      if (this.err) { this.err = ''; this.el.querySelector('.sa-err')?.remove(); }
    });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'saClue') { e.preventDefault(); this.tap('send'); } });
  }
  async lib() {
    return (this.L ||= await Promise.all([import('../pinochle/js/async.js'), import('../pinochle/js/avatar.js'), import('../pinochle/js/rivals.js'), import('../pinochle/js/guest.js')])
      .then(([a, v, r, gu]) => { this.rv = new r.Rivals(GAME, () => this.redraw()); v.onAvatars(() => this.redraw()); return { ...a, ...v, ...r, ...gu }; }));
  }
  get me() { return this.o.me(); }
  seat(g = this.row) { return g.players.findIndex((p) => p.id === this.me); }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  face(id) { return `<span class="sa-av">${this.L?.avatarHTML(id, '🙂') || '🙂'}</span>`; }
  redraw() { if (this.view) this.draw(); else if (this.o.inMenu()) this.o.changed(); }
  async rpc(args) {
    const { data, error } = await this.o.sb.rpc('secret_agents_duel', { p_id: this.row?.id, ...args });
    if (!error) return data;
    const m = error.message || '';
    const e = new Error(/fetch|network|load failed/i.test(m) ? 'Couldn’t reach the games server. Check your internet and try again.' : /could not find|schema cache/i.test(m) ? 'Taking turns isn’t switched on yet.' : m);
    if (/^stale/.test(m)) e.stale = true;
    throw e;
  }

  // ---- the start screen's one 📬 box
  card() {
    if (!this.me) return `<div class="acct">${HEAD}<button class="btn small" data-a="showSignIn">🔑 Sign in to play with a friend</button></div>`;
    const L = (this.games || []).filter((g) => g.state?.words), me = this.me, open = L.filter((g) => g.status === 'active');
    const mine = open.filter((g) => g.turn === me), wait = open.filter((g) => g.turn !== me);
    const items = this.L ? [...mine, ...wait, ...this.L.recent(L)].map((g) => {
      const t = this.them(g), st = g.state, done = g.status === 'done', my = !done && g.turn === me;
      const note = done ? (g.winners?.length === 2 ? '🎉 You won together' : st.late ? '⏰ Time ran out' : st.quit != null ? '🏳️ Ended early' : '😬 The agents got away')
        : `${my ? (st.ph === 'sd' ? 'Your turn: ⚡ last chance' : st.ph === 'guess' ? 'Your turn: guess their clue' : 'Your turn: give a clue') : 'Their turn'} · 🕵️ ${foundAll(st)} of ${ALLOF(st)}`;
      return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', rec: this.L.rowRecord(this.rv, t), note };
    }) : [];
    this.L?.wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = !this.L || this.games == null || this.L.veteran(this.games, this.rv);
    return `<div class="acct">${old ? '<h3>📬 Take turns with a friend</h3>' : HEAD}${this.err && !this.view ? `<p class="note">${esc(this.err)}</p>` : ''}${this.L ? this.L.challengesHTML(items, { attr: 'sa', face: (id) => this.L.avatarHTML(id, '🙂') }) + this.L.linkRowsHTML(this.links, 'sa') : ''}<button class="btn small ${mine.length ? 'gray' : 'go'}" data-sa="new">📬 New game for two</button></div>`;
  }
  waiting() { return !!this.me && (this.games || []).some((g) => g.status === 'active' && g.turn === this.me && g.state?.words); }
  // Only redraws the start screen when something changed, so a tap isn't lost to a redraw for nothing
  async pull() {
    if (!this.me) return;
    try { const L = await this.lib(); [this.games, this.links] = await Promise.all([L.listGames(GAME), L.myLinks(GAME)]); this.err = ''; } catch (e) { this.err = e.message; }
    const key = JSON.stringify([this.games, this.links, this.err]); if (key === this.seen) return; this.seen = key;
    if (!this.view && this.o.inMenu()) this.o.changed();
  }
  async start() {
    if (this.asked && this.me) { const id = this.asked; this.asked = null; this.open(id); }
    if (!this.me) return;
    await this.lib();
    this.stop ||= this.L.watchGames(() => (this.view === 'game' ? this.look() : !this.view && this.o.inMenu() && this.pull()), null, { live: false });   // checks now and then: no live connection
    this.rv.load(); await this.pull();
    const who = new URLSearchParams(location.search).get('challenge'); if (who) { history.replaceState(null, '', location.pathname); this.who = who; this.tap('new'); }   // from a friend's 👤 profile
  }
  // A ?g= link opened before signing in
  needsSignIn() { return !!this.asked && !this.me; }

  // ---- this file's own screen
  draw() {
    this.el.hidden = !this.view;
    if (!this.view) return;
    const keep = document.activeElement?.id === 'saClue';
    this.el.innerHTML = `<div class="in">${this.html()}</div>`;
    const f = this.el.querySelector('#saClue'); if (f) { f.value = this.word; if (keep) f.focus({ preventScroll: true }); }
  }
  toTop() { this.el.scrollTop = 0; }
  shut() { this.view = ''; this.row = null; this.map = ''; this.maps = null; this.pick = -1; this.ending = false; if (/[?&]g=/.test(location.search)) history.replaceState(null, '', location.pathname); }
  leave() { this.shut(); this.draw(); this.o.changed(); this.pull(); }
  html() {
    const err = this.err ? `<p class="sa-err" role="alert">${esc(this.err)}</p>` : '';
    if (this.view === 'new') return this.newHTML(err);
    if (this.view === 'sent') return `${this.L.linkSentHTML(this.url, this.said, 'sa')}<div class="row"><button class="btn gray" data-sa="close">☰ Back</button></div>`;
    if (this.view === 'clues' && this.row) return this.cluesHTML();
    if (this.row && this.map) return this.gameHTML(err);
    return `<h2>🕵️ Secret Agents</h2>${err || '<p>⏳ One moment…</p>'}<div class="row"><button class="btn gray" data-sa="close">☰ Back</button></div>`;
  }
  newHTML(err) {
    const P = this.people; if (P) this.L.wantAvatars(P.map((p) => p.id));
    const rows = !P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="sa-row ${this.who === p.id ? 'on' : ''}" data-sa="who" data-v="${esc(p.id)}" aria-pressed="${this.who === p.id}">${this.face(p.id)}<span>${esc(p.name)}${this.rv?.ready ? (this.rv.get(p.id) ? this.L.rivalHTML(this.rv.get(p.id), p.name) : '<small class="jgr">🤝 Your first game together</small>') : ''}</span><b>${this.who === p.id ? '✅' : ''}</b></button>`).join('')
      : '<p>You don’t have any friends here yet. <a href="../#friends" style="color:#a5d8ff">👥 Add one</a> by their username, or send a link.</p>';
    const seg = (list, cur, a) => `<div class="seg">${list.map(([v, l, s]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-sa="${a}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}${s ? ` <small>${s}</small>` : ''}</button>`).join('')}</div>`;
    return `<h2>📬 New game for two</h2>${err}<h3>Who do you want to play with?</h3>${rows}
      ${P ? `${this.L.linkPickHTML(this.who === 'link', 'sa')}<h3>🔤 Words</h3>${seg(PACKS, this.cfg.pack, 'pack')}<h3>📣 Clues you get together</h3>${seg(CLUES, this.cfg.clues, 'nclues')}${this.L.limitHTML(this.L.LIMIT, 'sa')}` : ''}
      <div class="row"><button class="btn gray" data-sa="close">↩️ Back</button>${P ? `<button class="btn go" data-sa="create" ${this.who && !this.busy ? '' : 'disabled'}>${this.busy ? '⏳ One moment…' : this.who === 'link' ? '🔗 Make the link' : '📬 Start'}</button>` : ''}</div>`;
  }
  // What a card is, for me: its class, icon and words. Before the end I only know my own map and the cards turned over.
  kind(i) {
    const st = this.row.state, k = this.seat(), o = st.open?.[i], over = this.row.status !== 'active', name = this.them().name;
    const what = (x, s) => (x === 'a' ? (s === k ? ['kg', '▲', 'your agent'] : ['k1', '●', `${name}’s agent`]) : x === 'x' ? ['kx', '🎭', s === k ? 'your double agent' : `${name}’s double agent`] : ['kn', '🚶', 'bystander']);
    if (o) return [...what(o.k, o.s), true];
    if (over && this.maps) { for (const s of [k, 1 - k]) { const x = this.maps[s][i]; if (x !== 'n') return [...what(x, s), false]; } return null; }
    const x = this.map[i]; return x === 'n' ? null : [...what(x, k), false];
  }
  // Version 2: a card I already know isn't one of my partner's agents (I picked it and it was a bystander on their map)
  // shows a 🚶 and can't be picked by me; one that's a bystander on both maps is done with.
  known(i, s) { return !!((this.row.state.b?.[i] || 0) & (1 << s)); }
  boardHTML(tap) {
    const st = this.row.state, k = this.seat(), o = 1 - k, two = v2(st);
    return `<div class="sa-board">${st.words.map((w, i) => {
      let kd = this.kind(i), open = kd?.[3];
      const gone = two && !open && this.known(i, 0) && this.known(i, 1), mineOut = two && !open && this.known(i, o);
      if (gone && !kd) kd = ['kn', '🚶', 'bystander', true];
      const can = tap && !open && !gone && (two ? !mineOut : this.map[i] === 'n');
      const cls = ['card', kd ? kd[0] : '', open || gone ? 'open' : kd ? 'peek' : '', tap && !two && !open && this.map[i] !== 'n' ? 'mine' : '', tap && mineOut && !gone ? 'out' : '', can && i === this.pick ? 'pick' : ''].join(' ');
      const note = gone ? ', a bystander on both maps' : mineOut ? `, not one of ${this.them().name}’s agents` : '';
      return `<button class="${cls}" ${can ? `data-sa="card" data-v="${i}"` : 'tabindex="-1"'} aria-label="${esc(`${w}${kd ? `, ${kd[2]}` : ''}${open ? ', turned over' : ''}${note}`)}">${kd ? `<i class="ic">${kd[1]}</i>` : ''}<span class="w ${w.length > 8 ? 'long' : ''}" style="--n:${w.length}">${esc(w)}</span>${mineOut && !gone ? '<i class="bys" aria-hidden="true">🚶</i>' : ''}</button>`;
    }).join('')}</div>`;
  }
  keyHTML() {
    const n = esc(this.them().name), over = this.row.status !== 'active';
    return `<div class="sa-key"><span class="lg kg">▲ Your agents</span><span class="lg k1">● ${n}’s agents</span><span class="lg kn">🚶 Bystander</span><span class="lg kx">🎭 Double agent</span></div>${over ? '' : v2(this.row.state) ? `<p class="soft" style="font-size:15px;margin:2px 0">Only you can see your own map: the cards with a colored edge. A few of your agents are ${n}’s too. A 🚶 in the corner: you know it isn’t one of ${n}’s agents.</p>` : `<p class="soft" style="font-size:15px;margin:2px 0">Only you can see your own map: the cards with a colored edge. Your partner’s agents are somewhere else.</p>`}`;
  }
  // A clue and the cards turned over for it, in a line: "Ann gave OCEAN 2: ✅ WHALE 🚶 BOAT"
  picksHTML(c) {
    const st = this.row.state;
    return c.p.map((i) => { const kd = st.open?.[i]?.s === c.by ? this.kind(i) : ['kn', '🚶']; return `<span class="sa-chip ${kd[0]}">${kd[1]} ${esc(st.words[i])}</span>`; }).join(' ');
  }
  newsHTML() {
    const st = this.row.state, h = st.h || [], k = this.seat(), n = esc(this.them().name), mine = this.row.turn === this.me;
    const line = (c) => {
      const good = c.p.filter((i) => st.open[i]?.k === 'a' && st.open[i].s === c.by).length, by = c.by === k;
      const what = c.sd ? '⚡ the last chance' : `<b>${esc(c.w)} ${c.n}</b>`;
      const who = by ? `${n} guessed for ${c.sd ? 'your agents on' : 'your clue'} ${what}` : `You guessed for ${c.sd ? `${n}’s agents on` : `${n}’s clue`} ${what}`;
      return `${who}: ${c.p.length ? this.picksHTML(c) : 'no cards yet'}${good ? ` <b>${good === 1 ? 'One agent found!' : `${good} agents found!`}</b>` : ''}`;
    };
    if (!h.length) return '';
    if (mine && (st.ph === 'guess' || st.ph === 'sd')) { const prev = h[h.length - 2]; return prev && prev.by === k && prev.e ? `<div class="sa-news">${line(prev)}</div>` : ''; }
    const last = h[h.length - 1]; return last.e ? `<div class="sa-news">${line(last)}</div>` : '';
  }
  gameHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), n = esc(them.name), over = g.status !== 'active', mine = !over && g.turn === this.me;
    const lim = v2(st) ? clueCount(st.cfg?.clues) : +st.cfg?.clues || 10, both = foundAll(st), ALL = ALLOF(st), cur = (st.h || [])[st.h.length - 1];
    this.L.wantAvatars(g.players.map((p) => p.id));
    let act = '', tap = false, lock = '';
    if (over) {
      const won = g.winners?.length === 2;
      act = `<p class="sa-done">${won ? `🎉 You found all ${ALL} agents together!` : st.why === 'double' ? '🎭 The double agent got you!' : st.why === 'sd' ? '😬 A bystander on the last chance!' : st.why === 'clues' ? '⏳ Out of clues!' : this.L.lateText(st, k, them.name) || (st.quit === k ? '🏳️ You ended the game.' : `🏳️ ${n} ended the game.`)}</p>
        ${!won && ['double', 'clues', 'sd'].includes(st.why) ? `<p>You found ${both} of ${ALL} agents. Here’s where everyone was hiding.</p>` : ''}`;
      if (this.rvAt !== g.id) { this.rvAt = g.id; this.rv?.load(); }
      if (this.rv?.ready && st.quit == null) act += this.L.rivalBox(this.rv.get(them.id), them.name, 'Together in Secret Agents');
    } else if (mine && st.ph === 'sd') {
      tap = true;
      const l = st.last && st.last.by === k && cur.p.includes(st.last.i) ? st.last : null;
      act = `${l ? `<p class="ev">✅ <b>${esc(st.words[l.i])}</b> is one of ${n}’s agents!</p>` : ''}<div class="sa-sd">⚡ Last chance! The clues ran out.</div>
        <p>Pick ${n}’s agents that are still hiding, with no clue. <b>One wrong card and the mission is lost.</b></p>
        <p class="soft" style="font-size:15px">Tap ✋ when you’re done${(st.sd || []).length > 1 ? `, then ${n} gets a last chance to find yours` : ''}.</p>`;
      lock = `<div class="sa-lock"><button class="btn gold" data-sa="lock" ${this.pick < 0 || this.busy ? 'disabled' : ''}>${this.pick < 0 ? '👆 Tap a card' : `🔒 Lock in ${esc(st.words[this.pick])}`}</button><button class="btn gray" data-sa="stop" ${this.busy ? 'disabled' : ''}>✋ I’m done</button></div>`;
    } else if (mine && st.ph === 'guess') {
      tap = true;
      const l = st.last && st.last.by === k && cur.p.includes(st.last.i) ? st.last : null, some = cur.p.length > 0;
      act = `${l ? `<p class="ev">✅ <b>${esc(st.words[l.i])}</b> is one of ${n}’s agents! ${st.left || v2(st) ? 'Guess again, or stop here.' : ''}</p>` : `<p class="ev">Your turn: <b>${n}</b> sent you a clue.</p>`}
        <div class="clue tg" style="margin:4px auto"><span class="cw">${esc(cur.w)}</span><span class="cn">${cur.n}</span></div>
        <p>${v2(st) ? 'Tap a card, then lock it in. Keep going as long as you find agents!' : `Tap a card, then lock it in. You can turn over up to <b>${plural(st.left, 'more card')}</b>.`}</p>`;
      lock = `<div class="sa-lock"><button class="btn gold" data-sa="lock" ${this.pick < 0 || this.busy ? 'disabled' : ''}>${this.pick < 0 ? '👆 Tap a card' : `🔒 Lock in ${esc(st.words[this.pick])}`}</button><button class="btn gray" data-sa="stop" ${some && !this.busy ? '' : 'disabled'}>✋ Stop guessing</button></div>`;
    } else if (mine) {
      const left = myLeft(st, this.map, k);
      act = `<p class="ev">Your turn: give ${n} a clue for your agents.</p>
        <div class="sa-form"><div class="clueForm"><input id="saClue" maxlength="${E.MAX_CLUE}" placeholder="One word" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Your clue: one word">
        <div class="num"><button data-sa="num" data-v="-1" aria-label="Fewer" ${this.num <= 1 ? 'disabled' : ''}>−</button><b aria-label="Number of cards">${this.num}</b><button data-sa="num" data-v="1" aria-label="More" ${this.num >= Math.min(9, left) ? 'disabled' : ''}>+</button></div></div>
        <p class="soft" style="font-size:15px">The number says how many of your ▲ agents the word is for (${left} still hiding).</p>
        <div class="row" style="margin-top:6px"><button class="btn go" data-sa="send" ${this.busy ? 'disabled' : ''}>📣 Send the clue</button></div></div>`;
    } else {
      act = `<p class="ev">⏳ <b>${n}</b>’s turn: ${st.ph === 'sd' ? '⚡ a last chance to find your agents, with no clue' : st.ph === 'guess' ? `guessing your clue <b>${esc(cur.w)} ${cur.n}</b>` : 'giving you a clue'}.</p>
        <p>${g.deadline ? `⏰ ${this.L.timeLeft(g)} for ${n} to play.` : ''}</p>
        ${['off', 'install'].includes(this.push) ? '<div class="row"><button class="btn small" data-sa="bell">🔔 Tell me when it’s my turn</button></div>' : ''}`;
    }
    if (mine && g.deadline) act += `<p class="soft" style="font-size:15px">⏰ ${this.L.timeLeft(g)} to play.</p>`;
    const foot = over
      ? `<div class="row"><button class="btn go" data-sa="again">🔁 Play again with ${n}</button></div><div class="row"><button class="btn gray small" data-sa="clues">📜 Every clue</button><button class="btn gray small" data-sa="hide">🗑️ Take off my list</button><button class="btn gray small" data-sa="close">☰ Back</button></div>`
      : `<div class="row"><button class="btn gray small" data-sa="close">☰ Back</button>${this.ending ? '' : '<button class="btn gray small" data-sa="quit">🏳️ End the game</button>'}</div>
        ${this.ending ? `<p><b>End it for both of you? It won’t count.</b></p><div class="row"><button class="btn gray small" data-sa="keep">↩️ Keep playing</button><button class="btn red small" data-sa="quit2">🏳️ Yes, end it</button></div>` : ''}`;
    return `<div class="sa-top"><button data-sa="close" aria-label="Back">☰</button><b>🕵️ Secret Agents</b><button data-sa="clues" aria-label="Every clue so far">📜 Clues</button></div>
      <div class="sa-vs"><div>${this.face(this.me)}You</div><span>🤝</span>${this.L.themLink(them, this.face(them.id))}</div>
      <div class="sa-count"><span>🕵️ Found ${both} of ${ALL}</span><span>${st.ph === 'sd' && !over ? '⚡ Last chance' : `📣 ${plural(Math.max(0, lim - (st.used || 0)), 'clue')} left`}</span></div>
      ${err}${this.newsHTML()}<div class="act">${act}</div>${this.boardHTML(tap)}${lock}${this.keyHTML()}${this.L.guestNote()}${foot}`;
  }
  cluesHTML() {
    const st = this.row.state, k = this.seat(), n = esc(this.them().name);
    const rows = [...(st.h || [])].reverse().map((c) => `<div class="sa-cl ${c.by === k ? '' : 'them'}"><b>${c.by === k ? '▲' : '●'} ${c.sd ? '⚡ Last chance' : `${esc(c.w)} ${c.n}`}</b><small>${c.sd ? (c.by === k ? `${n} looking for yours` : `you looking for ${n}’s`) : c.by === k ? `your clue for ${n}` : `${n}’s clue for you`}</small><div>${c.p.length ? this.picksHTML(c) : '<span class="soft">No cards yet</span>'}</div></div>`).join('');
    return `<h2>📜 Every clue</h2>${rows || '<p class="soft">No clues yet.</p>'}<div class="row"><button class="btn go" data-sa="back">👍 Back to the game</button></div>`;
  }

  // ---- what the buttons do
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message || String(e); if (e.stale && this.row) this.open(this.row.id); return null; } finally { this.busy = false; if (this.view) this.draw(); } }
  got(d) {
    const was = this.row;
    this.row = d.game; this.map = d.map || ''; this.maps = d.maps || null;
    if (!was || was.id !== d.game.id || was.version !== d.game.version) this.pick = -1;
    if (was?.id === d.game.id && d.game.status === 'active' && d.game.turn === this.me && d.game.state.ph === 'clue' && was.state?.ph !== 'clue') { this.word = ''; this.num = 1; }
  }
  async tap(a, v) {
    if (a === 'open') return this.open(v);
    if (a === 'close') return this.leave();
    if (a === 'back') { this.view = 'game'; this.draw(); this.toTop(); return; }
    if (a === 'clues') { this.view = 'clues'; this.draw(); this.toTop(); return; }
    if (a === 'new' || a === 'again') {
      if (a === 'again' && this.row) { this.who = this.them().id; this.cfg = { ...this.cfg, ...this.row.state.cfg }; this.cfg.clues = clueCount(this.cfg.clues); }
      this.shut(); this.err = ''; this.people = null; this.view = 'new'; this.draw(); this.toTop();
      try { const L = await this.lib(); this.rv.load(); this.people = await L.friendPeople(); if (this.who !== 'link' && !this.people.some((p) => p.id === this.who)) this.who = this.people.length === 1 ? this.people[0].id : null; } catch (e) { this.people = []; this.err = e.message; }
      if (this.view === 'new') this.draw(); return;
    }
    if (a === 'who') { this.who = v; this.draw(); return; }
    if (a === 'pack' || a === 'nclues') { if (a === 'pack') this.cfg.pack = v; else this.cfg.clues = +v; try { localStorage.setItem(CFG_KEY, JSON.stringify(this.cfg)); } catch (e) { /* */ } this.draw(); return; }
    if (a === 'limit') { this.L.setLimit(+v); this.draw(); return; }
    if (a === 'share') { this.said = this.L.sharedSaid(await this.L.shareLink(this.url, `🕵️ ${this.o.name()} wants to play Secret Agents with you!`)); this.draw(); return; }
    if (a === 'relink') { await this.L.shareLink(this.L.linkFor(v), `🕵️ ${this.o.name()} wants to play Secret Agents with you!`); return; }
    if (a === 'unlink') { await this.L.cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'create') return this.create();
    if (a === 'card') { const i = +v; this.pick = this.pick === i ? -1 : i; this.draw(); return; }
    if (a === 'num') { const left = myLeft(this.row.state, this.map, this.seat()); this.num = Math.max(1, Math.min(9, left, this.num + +v)); this.draw(); return; }
    if (a === 'lock') { const i = this.pick; if (i < 0) return; await this.move({ p_act: 'guess', p_i: i }); return; }
    if (a === 'stop') { await this.move({ p_act: 'stop' }); return; }
    if (a === 'send') {
      const w = E.clean(this.word), bad = E.clueProblem({ words: this.row.state.words, open: this.row.state.open || [] }, w);
      if (bad) { this.err = bad; this.draw(); return; }
      await this.move({ p_act: 'clue', p_w: w, p_n: this.num }); return;
    }
    if (a === 'bell') { try { this.push = await this.L.notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; await this.L.hideGame(id).catch(() => {}); return this.leave(); }
    if (a === 'quit') { this.ending = true; this.draw(); return; }
    if (a === 'keep') { this.ending = false; this.draw(); return; }
    if (a === 'quit2') {
      await this.work(async () => { const g = await this.L.getGame(this.row.id); if (g.status !== 'active') return; await this.L.makeMove(g, { state: { ...g.state, quit: this.seat() }, done: true, winners: [], resign: true, summary: `${this.o.name()} ended the game.` }); });
      this.ending = false; return this.open(this.row.id);
    }
  }
  async move(args) {
    const before = this.row;
    const d = await this.work(() => this.rpc({ ...args, p_version: before.version }));
    if (!d) return;
    this.got(d); this.o.used?.(d.game.id);
    if (d.game.status !== 'active' || d.game.turn !== this.me) { this.L.notifyMove(d.game.id); if (d.game.status === 'active') this.L.notifications.status().then((s) => { this.push = s; this.draw(); }).catch(() => {}); }
    this.draw();
    if (args.p_act === 'clue' || d.game.turn !== this.me) this.toTop();
  }
  async create() {
    const me = this.me, to = this.who, cfg = { pack: this.cfg.pack, clues: clueCount(this.cfg.clues) }, recent = load(RECENT_KEY) || [];
    const words = E.deal(cfg.pack, recent), state = { v: 2, cfg, words, open: Array(25).fill(null), b: Array(25).fill(0), h: [], ph: 'clue', used: 0 };
    try { localStorage.setItem(RECENT_KEY, JSON.stringify([...words, ...recent].slice(0, 75))); } catch (e) { /* */ }
    if (to === 'link') {   // 🔗 whoever opens it plays with me, and gives the first clue
      const url = await this.work(() => this.L.makeLink({ game: GAME, label: LABEL, state, summary: `${this.o.name()} wants to play Secret Agents with you.` }));
      if (url) { this.url = url; this.said = ''; this.who = null; this.view = 'sent'; this.draw(); this.toTop(); }
      return;
    }
    const row = await this.work(() => this.L.createGame({ game: GAME, label: LABEL, players: [me, to], turn: me, state, summary: `${this.o.name()} started a Secret Agents game with you.` }));
    if (row) await this.open(row.id);
  }
  async open(id) {
    this.err = ''; this.ending = false; this.view = 'game'; if (this.row?.id !== id) { this.row = null; this.map = ''; this.word = ''; this.num = 1; }
    this.draw(); this.toTop();
    try {
      await this.lib(); this.row = this.row?.id === id ? this.row : { id };
      const d = await this.rpc({ p_id: id }); if (this.view !== 'game' && this.view !== 'clues') return;
      this.got(d); history.replaceState(null, '', `${location.pathname}?g=${id}`);
      this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {});
    } catch (e) { this.row = null; this.err = e.message; }
    if (this.view) this.draw();
  }
  // Every 20 seconds while the screen shows (only when it's not my move): has my partner played?
  async look() {
    const r = this.row; if (!r?.version || this.busy || (r.status === 'active' && r.turn === this.me)) return;
    try {
      const g = await this.L.getGame(r.id);
      if (g && g.version > r.version && this.row?.id === r.id && !this.busy) { const d = await this.rpc({ p_id: r.id }); if (this.row?.id === r.id) { this.got(d); this.draw(); } }
    } catch (e) { /* later */ }
  }
}
