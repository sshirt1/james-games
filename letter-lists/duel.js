// 📬 Letter Lists challenges for two: a 🤝 team game played on your own time. You both get the same letter and the same categories,
// each plays whenever you like (even at the same time), and every answer you BOTH gave scores a point together. Nobody wins: your
// points together are the score to beat next time with that friend.
//   A round is like the live game's: the letter rolls, then the clock runs (it starts when you tap Start, and keeps going if you leave).
//   Until you've both finished a round, your answers stay in the database (letter_lists_duel() in supabase/letter_lists_duel.sql),
//   never in the game's state, so neither sees the other's list first. Then the round shows to both, with the matches.
//   Two answers match when they're the same word: capitals, spaces, "the", a plural ending and small misspellings of words the game
//   knows don't matter (keys() below). An answer that doesn't start with the letter never matches. There's no voting: if you both
//   thought of it, it counts.
// It's a row of jg_async_games (pinochle/js/async.js): the 📬 box, ⏰ time limits, 🔗 links and 👤 guests all come from there.
// 🔁 Since Jan 1, 2027 (the owner's choice) it's a match that keeps going, like the other challenges (pinochle/js/match.js): each
// letter is one round, saved by itself with state.match, and the next letter is ready as soon as you've both finished. Either of you
// can 🏁 End the match. state.tot is how many you'd matched in the rounds before, so the match's total shows without the old rows.
// The host picks the categories (6, 9 or 12), the time to write and 🧒 Easy, 🙂 Medium (both kinds) or 🧠 Hard. Challenges
// made before keep their 1, 3 or 5 rounds (no state.match) and play out as before.
const E = window.LetterListsEngine;
const GAME = 'letter-lists', LABEL = '📝 Letter Lists', KEPT = 'letterLists.duel.v1', CFG = 'letterLists.duelCfg', EASY = 'letterLists.easy';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const matches = (n) => `${n} match${n === 1 ? '' : 'es'}`;
const HEAD = '<h3>📬 Team up with a friend</h3><p class="soft">You both get the same letter and list, and play whenever you like. Every answer you both wrote is a point for your team! A new letter comes next, as long as you both play.</p>';
// 🧒 Easy is the game's Easy categories, 🧠 Hard its Harder ones, and 🙂 Medium a mix of both
const LEVELS = { easy: ['🧒 Easy', ['easy']], medium: ['🙂 Medium', ['easy', 'hard']], hard: ['🧠 Hard', ['hard']] };
const DEF = { count: 6, time: 120, level: 'easy' };
const levelOf = (c = {}) => (LEVELS[c.level] ? c.level : Array.isArray(c.packs) && c.packs.includes('hard') ? (c.packs.includes('easy') ? 'medium' : 'hard') : 'easy');
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

// The words two answers are matched by: the answer, and the word the game knows it as, each as E.forms() gives them (no spaces,
// with and without a plural ending), only ones that start with the letter. [] for a blank answer or one with the wrong letter.
export function keys(cat, L, text) {
  const x = E.check(cat, L, text); if (x.status === 'empty' || x.status === 'bad') return [];
  const out = new Set(E.forms(E.norm(x.text)));
  if (x.word) for (const f of E.forms(E.norm(x.word))) out.add(f);
  const l = L.toLowerCase(); return [...out].filter((f) => f[0] === l).slice(0, 6);
}
const catOf = (c) => ({ id: c[0], emoji: c[1], name: c[2] });
// The letter and categories of each round, made the same way as the live game's (no family categories: your friend doesn't have them)
export function makeRounds(cfg) {
  const S = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { mode: 'match', count: cfg.count, time: cfg.time, packs: cfg.packs, allLetters: false, endType: 'rounds', endValue: cfg.rounds } });
  return Array.from({ length: cfg.rounds }, () => { E.startRound(S); return { L: S.letter, c: S.cats.map((c) => [c.id, c.emoji, c.name]) }; });
}
// A new round's settings: one letter (a match's rounds have one each), the categories, the time and the level
const cleanCfg = (c = {}) => { const level = levelOf(c); return { rounds: 1, count: [6, 9, 12].includes(+c.count) ? +c.count : DEF.count, time: [60, 120, 180].includes(+c.time) ? +c.time : DEF.time, level, packs: LEVELS[level][1].slice() }; };
const cfgKey = (c) => `${+c.rounds || 1}|${c.count}|${c.time}|${levelOf(c)}`;
const cfgName = (c) => `${+c.rounds > 1 ? `${plural(+c.rounds, 'round')} of ` : ''}${c.count} categories, ${c.time / 60} min, ${LEVELS[levelOf(c)][0]}`;

const CSS = `#lld{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;background:linear-gradient(160deg,#0f4c66,#072536);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#lld[hidden]{display:none}
#lld .lld-top{display:flex;align-items:center;gap:8px;padding:8px 12px}
#lld .lld-top b{flex:1;text-align:center;font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lld .lld-body{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 12px 16px}
#lld .lld-card{max-width:680px;margin:0 auto;text-align:center}
#lld .lld-card h2{margin:6px 0 10px;font-size:28px}
#lld .lld-card h3{margin:14px 0 6px}
#lld .lld-card p{margin:8px 0;font-size:18px}
#lld .err{color:#ffa8a8;font-weight:700}
#lld .wide{display:block;width:100%;min-height:60px;margin:10px 0 0;font-size:20px;font-weight:800;border-radius:16px;background:#3d6b80;box-shadow:0 5px 0 #284a5a;color:#fff}
#lld .wide.go{background:#2bb673;box-shadow:0 5px 0 #1d7f50}
#lld .wide:active:not(:disabled){transform:translateY(4px);box-shadow:0 1px 0 rgba(0,0,0,.3)}
#lld .vs{display:flex;align-items:center;justify-content:center;gap:14px;margin:6px 0 10px;font-weight:800;font-size:18px}
#lld .vs>div,#lld .vs>a{display:flex;flex-direction:column;align-items:center;gap:4px;color:inherit}
#lld .av,.duelbox .av{width:48px;height:48px;border-radius:50%;overflow:hidden;background:#fff;display:inline-grid;place-items:center;font-size:28px;flex:none}
#lld .av svg,#lld .av img{width:100%;height:100%}
#lld .score{display:inline-block;background:#ffd43b;color:#0b3d52;border-radius:16px;padding:6px 16px;font-weight:900;font-size:22px;margin:4px 0}
#lld .row{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;margin-top:8px;padding:8px 12px;border-radius:16px;background:rgba(255,255,255,.1);color:#fff;font-weight:700;font-size:19px;text-align:left}
#lld .row.on{background:#ffe066;color:#0b3d52}
#lld .row>span:nth-child(2){flex:1;min-width:0}
#lld .row small{display:block;font-weight:500;font-size:15px;opacity:.85}
#lld .seg{margin:2px 0}
#lld .rnd{background:rgba(0,0,0,.22);border-radius:16px;padding:8px 10px;margin:10px 0;text-align:left}
#lld .rnd .hd{display:flex;align-items:center;gap:8px;font-weight:800;font-size:18px;flex-wrap:wrap;margin-bottom:4px}
#lld .rnd .hd .lt{width:38px;height:38px;border-radius:10px;background:#ffd43b;color:#0b3d52;display:grid;place-items:center;font-weight:900;font-size:24px}
#lld .rnd .hd .pts{margin-left:auto;background:#ffd43b;color:#0b3d52;border-radius:10px;padding:2px 10px;font-weight:900}
#lld .pair{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr) 34px;gap:6px;align-items:center;padding:5px 6px;border-radius:12px;margin:3px 0;background:rgba(255,255,255,.05);font-size:16px}
#lld .pair.hit{background:rgba(43,182,115,.32)}
#lld .pair>span{overflow-wrap:anywhere}
#lld .pair .c{font-weight:700;color:#a9d3e3;font-size:15px}
#lld .pair .w{font-weight:800}
#lld .pair .w.none{opacity:.4;font-weight:600}
#lld .pair.head{background:none;font-size:14px;color:#a9d3e3;font-weight:700;padding-top:0;padding-bottom:0}
#lld .pair .m{text-align:center;font-size:20px}
#lld .lld-bar{display:flex;align-items:center;justify-content:center;gap:12px;padding:2px 12px 8px;flex-wrap:wrap}
#lld .lld-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:10px;max-width:1300px;margin:0 auto}
#lld .lld-list.wait{filter:blur(5px) brightness(.7);pointer-events:none}
@media (max-width:700px){#lld .lld-bar .btn{min-height:52px;font-size:17px;padding:0 12px}#lld .lld-list{grid-template-columns:1fr}#lld .pair{font-size:15px;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 28px}}
.duelbox{background:rgba(255,255,255,.08);border-radius:16px;padding:10px 12px;margin:12px 0;text-align:left}
.duelbox h3{margin:4px 0 6px;text-align:center}.duelbox p{font-size:16px!important;text-align:center}
.duelbox .jgch-row{color:#fff}.duelbox .jgch-row.hot{color:#2b2540}
.duelbox .jgch-link{color:#fff}.duelbox .jgch-link.on{color:#2b2540}`;

export class Duels {
  // o: { me(): my account id, myName(), signIn(), inMenu(), render() }
  constructor(o) {
    this.o = o; this.games = null; this.links = []; this.row = null; this.mine = []; this.err = ''; this.view = ''; this.busy = false; this.push = 'off'; this.skew = 0;
    this.cfg = cleanCfg(load(CFG) || DEF); this.asked = new URLSearchParams(location.search).get('g');
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    this.el = document.createElement('div'); this.el.id = 'lld'; this.el.hidden = true; document.body.append(this.el);
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-lld]'); if (!b || b.disabled) return; e.stopPropagation(); this.tap(b.dataset.lld, b.dataset.v); }, true);
    this.el.addEventListener('input', (e) => { const t = e.target; if (t.dataset.lldAns != null) this.typed(+t.dataset.lldAns, t.value); });
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation(); const t = e.target; if (e.key !== 'Enter' || t.dataset.lldAns == null) return; e.preventDefault();
      const nx = this.el.querySelector(`[data-lld-ans="${+t.dataset.lldAns + 1}"]`); if (nx && !nx.readOnly) nx.focus(); else t.blur();
    });
    addEventListener('pagehide', () => this.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }
  // async.js, avatar.js, rivals.js and guest.js load only for someone signed in (the game still opens offline)
  async lib() {
    return (this.L ||= await Promise.all([import('../pinochle/js/async.js'), import('../pinochle/js/avatar.js'), import('../pinochle/js/rivals.js'), import('../pinochle/js/guest.js'), import('../pinochle/js/match.js')])
      .then(([a, v, r, gu, M]) => { v.onAvatars(() => this.redraw()); return { ...a, ...v, ...r, ...gu, M }; }));
  }
  seat(g = this.row) { return g.players.findIndex((p) => p.id === this.o.me()); }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  rounds(g = this.row) { return g.state.rs.length; }
  face(id) { return `<span class="av">${this.L?.avatarHTML(id, '🙂') || '🙂'}</span>`; }
  async rpc(args) {
    const { supabaseClient: sb } = await import('../pinochle/js/account.js');
    const { data, error } = await sb.rpc('letter_lists_duel', args);
    if (error) throw new Error(/fetch|network|load failed/i.test(error.message) ? 'Couldn’t reach the games server. Check your internet and try again.' : /Could not find the function|does not exist|schema cache/i.test(error.message) ? 'Letter Lists challenges aren’t switched on yet.' : error.message);
    return data;
  }
  ok(g) { return g.state?.v === 1 && Array.isArray(g.state.rs); }
  left(g) { return this.rounds(g) - (g.state.c?.[this.seat(g)] || 0); }
  // 🔁 a match: its rounds, and how many you've matched in all of them up to this one
  mt(g = this.row) { return this.L?.M.matchOf(g) ? this.L.M : null; }
  total(g = this.row) { return (+g.state.tot || 0) + (+g.state.sc || 0); }
  num(g = this.row) { return (+g.state.match?.n || 0) + 1; }
  later(g = this.row) { const M = this.mt(g); return M ? (this.games || []).filter((x) => M.matchOf(x)?.id === g.state.match.id && +M.matchOf(x).n > +g.state.match.n).sort((a, b) => +M.matchOf(b).n - +M.matchOf(a).n)[0] || null : null; }
  // My best score together with this friend for these settings (a whole round or challenge, not stopped or run out of time)
  best(themId, c, skip) {
    const n = (this.games || []).filter((g) => this.ok(g) && g.id !== skip && g.status === 'done' && g.state.quit == null && !g.state.late && g.state.r?.length === g.state.rs.length
      && cfgKey(g.state.cfg) === cfgKey(c) && g.players.some((p) => p.id === themId)).map((g) => +g.state.sc || 0);
    return n.length ? Math.max(...n) : null;
  }

  // ---- the start screen's one 📬 box: how it works (until you've had a challenge), your challenges, and New challenge
  card() {
    if (!this.o.me()) return `${HEAD}${this.why ? `<p class="note">${esc(this.why)}</p>` : ''}<button class="btn small" data-lld="sign" style="display:block;margin:6px auto">🔑 Sign in to team up</button>`;
    const M = this.L?.M, L0 = (this.games || []).filter((g) => this.ok(g)), L = M ? M.matchRows(L0).filter((g) => !M.matchOf(g) || M.inBox(g)) : L0, open = L.filter((g) => g.status === 'active');
    const items = this.L ? [...open.filter((g) => this.left(g)), ...open.filter((g) => !this.left(g)), ...L.filter((g) => g.status === 'done' && M.matchOf(g)), ...this.L.recent(L.filter((g) => !M.matchOf(g)))].map((g) => {
      const t = this.them(g), done = g.status === 'done', my = !done && this.left(g) > 0, st = g.state, R = this.rounds(g), k = this.seat(g), b = this.best(t.id, st.cfg, g.id);
      if (M.matchOf(g)) {   // 🔁 a match's newest round
        const x = M.tally(g), all = this.total(g), sum = `🤝 ${matches(all)} in ${plural(x.n, 'round')}`;
        const note = done ? (M.ended(g) != null ? `🏁 Match over · ${sum}` : `😴 Resting · ${sum}`) : `Round ${x.n + 1} · ${my ? (st.c?.[1 - k] ? 'They’ve played. Your turn' : 'Your turn') : 'You’ve played. Their turn'}${x.n ? ` · 🤝 ${all} so far` : ''}`;
        return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? (M.ended(g) != null ? '👀 See' : '▶️ Next round') : my ? '▶️ Play' : '⏳ Waiting', note, rec: b != null ? `🏆 Best round together: ${b}` : '' };
      }
      const note = done ? (st.late || st.quit != null ? `⏹️ Ended with ${matches(st.sc || 0)}` : `🤝 ${matches(st.sc || 0)} together`)
        : `${R > 1 ? `You: ${R - this.left(g)} of ${R} · Them: ${st.c?.[1 - k] || 0} of ${R} · ` : my ? (st.c?.[1 - k] ? 'They’ve played. Your turn! · ' : '') : 'You’ve played. Their turn · '}🤝 ${st.sc || 0}`;
      return { id: g.id, them: t, hot: my, left: this.L.timeLeft(g), go: done ? '👀 See' : my ? '▶️ Play' : '⏳ Waiting', note, rec: b != null ? `🏆 Best together: ${b}` : '' };
    }) : [];
    this.L?.wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = !this.L || this.games == null || this.L.veteran(this.games, null);
    return `${old ? '<h3>📬 Team challenges</h3>' : HEAD}${this.err && !this.view ? `<p class="note">${esc(this.err)}</p>` : ''}${this.L ? this.L.challengesHTML(items, { attr: 'lld', face: (id) => this.L.avatarHTML(id, '🙂') }) + this.L.linkRowsHTML(this.links, 'lld') : ''}<button class="btn small ${open.some((g) => this.left(g)) ? 'gray' : 'go'}" data-lld="new" style="display:block;margin:10px auto 0">📬 New challenge</button>`;
  }
  // Is there a challenge with a round still for me to play?
  waiting() { return !!this.o.me() && (this.games || []).some((g) => this.ok(g) && g.status === 'active' && this.left(g) > 0); }
  redraw() {
    if (this.view && this.view !== 'play') this.draw();
    else if (!this.view && this.o.inMenu()) { const b = document.getElementById('duels'); if (b) b.innerHTML = this.card(); }
  }
  async pull() {
    if (!this.o.me()) return;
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
    if (who && this.o.me()) { history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile or the ⚔️ Challenges page
  }
  signedOut() { this.stop?.(); this.stop = null; this.games = null; this.links = []; this.why = ''; this.shut(); }
  link() {
    const id = this.asked; if (!id) return; this.asked = null;
    if (this.o.me()) this.openGame(id);
    else { this.asked = id; if (!this.told) { this.told = true; this.why = 'A friend sent you a challenge! Sign in to play it.'; this.o.signIn(); } }
  }

  // ---- its screens (a layer over the game)
  shut() { this.view = ''; this.row = null; this.now = null; clearInterval(this.tick); this.el.hidden = true; if (/[?&]g=/.test(location.search) && !this.asked) history.replaceState(null, '', location.pathname); }
  close() { this.flush(); this.shut(); this.pull(); this.o.render(); }
  draw() {
    const err = this.err ? `<p class="err" role="alert">${esc(this.err)}</p>` : '';
    if (this.view === 'play') { this.playDraw(); return; }
    const body = this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${this.L.linkSentHTML(this.url, this.said, 'lld')}<button class="wide" data-lld="close">↩️ Back</button>`
      : this.row ? this.gameHTML(err) : `<p>⏳ One moment…</p>${err}<button class="wide" data-lld="close">↩️ Back</button>`;
    const y = this.el.querySelector('.lld-body')?.scrollTop || 0, same = this.el.dataset.view === this.view + (this.row?.id || '');
    this.el.innerHTML = `<div class="lld-top"><button class="icon" data-lld="close" aria-label="Back">☰</button><b>📝 Letter Lists team challenge</b><span style="width:52px"></span></div><div class="lld-body"><div class="lld-card">${body}</div></div>`;
    this.el.dataset.view = this.view + (this.row?.id || '');
    if (same) this.el.querySelector('.lld-body').scrollTop = y;
    this.el.hidden = false;
  }
  seg(list, cur, a) { return `<div class="seg">${list.map(([v, n]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-lld="${a}" data-v="${v}">${n}</button>`).join('')}</div>`; }
  newHTML(err) {
    const P = this.people && [...this.people].sort((a, b) => (b.id === this.pick) - (a.id === this.pick)); if (P) this.L.wantAvatars(P.map((p) => p.id));
    const c = this.cfg, best = (id) => { const b = this.best(id, c); return b != null ? `<small>🏆 Best together: ${b} (${esc(cfgName(c))})</small>` : ''; };
    const who = !P ? '<p>⏳ Finding your friends…</p>' : (P.length ? P.map((p) => `<button class="row ${this.pick === p.id ? 'on' : ''}" data-lld="who" data-v="${esc(p.id)}" aria-pressed="${this.pick === p.id}">${this.face(p.id)}<span>${esc(p.name)}${best(p.id)}</span><b>${this.pick === p.id ? '✅' : ''}</b></button>`).join('')
      : '<p>You don’t have any friends here yet. <a href="../#friends" style="color:#a5d8ff">👥 Add one</a> by their username, or send a link.</p>') + `<button class="row ${this.pick === 'link' ? 'on' : ''}" data-lld="who" data-v="link" aria-pressed="${this.pick === 'link'}"><span class="av">🔗</span><span>Send a link<small>For someone without an account. They can play as a guest.</small></span><b>${this.pick === 'link' ? '✅' : ''}</b></button>`;
    return `<h2>📬 New team challenge</h2>${err}<h3>Who’s on your team?</h3>${who}
      <h3>📋 Categories</h3>${this.seg([[6, '6'], [9, '9'], [12, '12']], c.count, 'count')}
      <h3>⏱️ Time to write</h3>${this.seg([[60, '1 min'], [120, '2 min'], [180, '3 min']], c.time, 'time')}
      <h3>📦 How hard?</h3>${this.seg(Object.entries(LEVELS).map(([v, [n]]) => [v, n]), c.level, 'level')}
      ${P ? this.L.limitHTML(this.L.LIMIT, 'lld') : ''}
      <button class="wide go" data-lld="create" ${this.pick && !this.busy ? '' : 'disabled'}>${this.busy ? '⏳ One moment…' : this.pick === 'link' ? '🔗 Make the link' : '📬 Send'}</button><button class="wide" data-lld="close">↩️ Back</button>`;
  }
  // One finished round: each category with both answers, the matches lit up
  roundHTML(i, k, them) {
    const st = this.row.state, x = st.r[i], R = st.rs[i], a = x.a[k] || [], b = x.a[1 - k] || [], w = (t) => (String(t || '').trim() ? `<span class="w">${esc(t)}</span>` : '<span class="w none">—</span>');
    return `<div class="rnd"><div class="hd"><span class="lt">${esc(R.L)}</span>${this.mt() ? `Round ${this.num()}` : this.rounds() > 1 ? `Round ${i + 1}` : 'Your lists'}<span class="pts">🤝 ${x.pts}</span></div>
      <div class="pair head"><span></span><span>You</span><span>${esc(them.name)}</span><span></span></div>
      ${R.c.map((c, j) => `<div class="pair ${x.m[j] ? 'hit' : ''}"><span class="c">${esc(c[1])} ${esc(c[2])}</span>${w(a[j])}${w(b[j])}<span class="m">${x.m[j] ? '👯' : ''}</span></div>`).join('')}</div>`;
  }
  gameHTML(err) {
    const g = this.row, st = g.state, k = this.seat(), them = this.them(), n = esc(them.name), R = this.rounds(), over = g.status === 'done', fin = this.mine.filter((x) => x.d).length, mid = this.mine.length > fin;
    const theirs = st.c?.[1 - k] || 0, unsent = !over && mid && !!this.kept(g.id, fin).d, b = this.best(them.id, st.cfg, g.id), sc = st.sc || 0, shown = st.r?.length || 0;
    const M = this.mt(), N = M ? this.num() : 0, stop = M ? M.ended(g) : null, later = M ? this.later() : null;
    this.L.wantAvatars(g.players.map((p) => p.id));
    let head, p = '';
    const vsBest = () => `<p>${b == null ? `Your first ${M ? 'round' : 'team challenge'} like this with ${n}. ${M ? 'Try to beat it next round!' : 'Play again to beat it!'}` : sc > b ? `🎉 A new best for you two (it was ${b})!` : sc === b ? 'That ties your best together!' : `Your best together is ${b}.`}</p>`;
    if (over && M && M.dropped(g)) { head = '🏁 Match over'; p = `<p>${M.stoppedText(g, k, them.name)}</p>`; }
    else if (over && (st.late || st.quit != null)) { head = M ? '⏰ Time ran out' : '⏹️ The challenge ended'; p = `<p>${this.L.lateText(st, st.quit, them.name) || `${st.quit === k ? 'You' : n} stopped the challenge.`} ${shown ? `You matched ${plural(sc, 'answer')} together.` : ''}</p>`; }
    else if (over) { head = `🤝 ${matches(sc)} ${M ? `in round ${N}` : 'together'}!`; p = vsBest() + (M && stop != null ? `<p>${M.stoppedText(g, k, them.name)}</p>` : ''); }
    else if (this.just?.id === g.id) { const x = st.r[this.just.n]; head = x.pts ? `🎉 You matched ${x.pts}${R > 1 ? ` in round ${this.just.n + 1}` : ''}!` : '🤔 No matches this time'; p = fin === R ? `<p>Now it’s up to ${n} to finish.</p>` : ''; }
    else if (fin === R) { head = '✅ You’re done!'; p = `<p>Now it’s up to ${n}. You’ll see their answers, and your matches, as soon as they finish.</p>`; }
    else if (unsent) { head = '📤 Sending your list…'; p = '<p>That round is finished. We’ll keep trying to send it.</p>'; }
    else {
      head = M ? `Round ${N}` : R > 1 ? `Round ${fin + 1} of ${R}` : `You and ${n}`;
      p = `<p>${theirs > fin ? `${n} has already played this one. Can you think alike? ` : ''}${mid ? '<b>Your clock is running!</b>' : `${st.cfg.count} categories, ${st.cfg.time / 60} min${M ? `, ${LEVELS[levelOf(st.cfg)][0]}` : ''}. The clock starts when you tap Start and <b>keeps going</b> if you leave.`}</p>`;
    }
    if (!over) p = `${M ? (b != null ? `<p>🏆 Best round together: ${b}</p>` : '') : `<p><span class="score">🤝 ${matches(sc)} so far</span>${b != null ? `<br>🏆 Best together: ${b}` : ''}</p>`}${p}${!M && R > 1 ? `<p class="soft">You: ${fin} of ${R} rounds · ${n}: ${theirs} of ${R}</p>` : ''}${g.deadline ? `<p class="soft">⏰ ${this.L.timeLeft(g)} to play.</p>` : ''}`;
    if (M) p += this.teamHTML(g, them.name);
    p += this.L.guestNote();
    const go = !over && fin < R ? `<button class="wide go" data-lld="play" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : unsent ? '🔄 Try again' : mid ? '▶️ Keep going' : '▶️ Start'}</button>`
      : over && M && stop == null ? (later ? `<button class="wide go" data-lld="open" data-v="${esc(later.id)}">▶️ On to round ${this.num(later)}</button>` : `<button class="wide go" data-lld="next" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : `▶️ Play round ${N + 1}`}</button>`)
      : over ? `<button class="wide go" data-lld="again" ${this.busy ? 'disabled' : ''}>🔁 ${M ? `Start a new match with ${n}` : `Team up with ${n} again`}</button>` : '';
    let list = Array.from({ length: shown }, (_, i) => this.roundHTML(i, k, them)).reverse().join('');
    // my lists for rounds they haven't played yet: only I can see them
    if (!over) for (let i = shown; i < fin; i++) {
      const R = st.rs[i], a = this.mine[i]?.a || [];
      list = `<div class="rnd"><div class="hd"><span class="lt">${esc(R.L)}</span>${this.mt() ? `Round ${this.num()}` : this.rounds() > 1 ? `Round ${i + 1}` : 'Your list'}<span class="pts">⏳</span></div><p class="soft" style="font-size:15px;margin:2px 0 6px">${n} can’t see this until they’ve played it too.</p>${R.c.map((c, j) => `<div class="pair"><span class="c">${esc(c[1])} ${esc(c[2])}</span><span class="w ${String(a[j] || '').trim() ? '' : 'none'}">${esc(String(a[j] || '').trim() || '—')}</span><span></span><span></span></div>`).join('')}</div>` + list;
    }
    const bell = !over && fin === R && ['off', 'install'].includes(this.push) ? '<button class="wide" data-lld="bell">🔔 Tell me when they finish</button>' : '';
    return `<h2>${head}</h2>${err}<div class="vs"><div>${this.face(this.o.me())}You</div><strong>🤝</strong>${this.L.themLink(them, this.face(them.id))}</div>${p}${go}${list}${bell}
      <button class="wide" data-lld="close">↩️ Back</button>${M ? this.endHTML(stop, later) : over ? '<button class="wide" data-lld="hide">🗑️ Take off my list</button>' : this.ending ? '<p style="margin:14px 0 0"><b>Stop it? Your matches so far stay, but you can’t add more.</b></p><button class="wide" data-lld="quit2">⏹️ Yes, stop it</button><button class="wide" data-lld="keep">Keep playing</button>' : '<button class="wide" data-lld="quit">⏹️ Stop the challenge</button>'}`;
  }

  // 🔁 The match's box: how long you've been a team, how many rounds and how many matches in all
  teamHTML(g, name) {
    const M = this.L.M, t = M.tally(g), since = t.at && new Date(`${t.at}T12:00:00`), c = g.status === 'done' && !M.dropped(g) ? M.cheer(t.n) : '';
    const day = since && !isNaN(since) ? since.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    return `<p class="jgm-box" style="margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.1);font-size:17px;line-height:1.35">${c ? `<b style="display:block;font-size:21px">${c}</b>` : ''}🔁 <b>Your team with ${esc(name)}</b>${day ? ` · since ${esc(day)}` : ''}<br>${t.n ? `${plural(t.n, 'round')} played · 🤝 ${matches(this.total(g))} in all` : M.ended(g) != null ? 'No rounds played' : 'The first round'}</p>`;
  }
  endHTML(stop, later) {
    if (stop != null || later) return '';
    return this.ending ? '<p style="margin:14px 0 0"><b>End the match? Every round you played still counts.</b></p><button class="wide" data-lld="end2">🏁 Yes, end it</button><button class="wide" data-lld="keep">Keep playing</button>'
      : '<button class="wide" data-lld="quit">🏁 End the match</button>';
  }
  // 🔁 The next round of this match (this.row, finished): a new letter with the same settings (or new ones), for both of us
  newRound(g, c) {
    const M = this.L.M, cfg = cleanCfg(c || g.state.cfg);
    return M.nextRound(g, { game: GAME, label: LABEL, turn: this.them(g).id, state: { v: 1, cfg, rs: makeRounds(cfg), c: [0, 0], r: [], sc: 0, tot: this.total(g) }, summary: `Round ${M.tally(g).n + 1}: a new letter is ready.` });
  }
  got1(row) { if (row) this.games = [row, ...(this.games || []).filter((x) => x.id !== row.id)]; return row; }
  async next(c) {
    const l = this.later(); if (l) return this.openGame(l.id);
    const row = this.got1(await this.work(() => this.newRound(this.row, c))); if (row) await this.openGame(row.id);
  }

  // ---- what the buttons do
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message || String(e); return null; } finally { this.busy = false; if (this.view && this.view !== 'play') this.draw(); } }
  got(d) { this.row = d.game; this.mine = d.mine || []; this.skew = Date.now() - d.now; this.games = (this.games || []).map((g) => (g.id === d.game.id ? d.game : g)); }
  saveCfg() { try { localStorage.setItem(CFG, JSON.stringify(this.cfg)); } catch (e) { /* */ } }
  async tap(a, v) {
    const me = () => this.o.myName() || 'Your friend';
    if (a === 'sign') { this.why = this.why || 'Challenges need an account, so your friend can find you. Sign in at the top.'; this.o.signIn(); return; }
    if (a === 'open') { this.openGame(v); return; }
    if (a === 'close') { if (this.view === 'play') { this.away(); return; } this.close(); return; }
    if (a === 'new' || a === 'again') {
      if (a === 'again') { this.pick = this.them().id; this.cfg = cleanCfg(this.row.state.cfg); }
      this.err = ''; this.people = null; this.row = null; this.view = 'new'; this.draw(); this.el.querySelector('.lld-body').scrollTop = 0;
      try { const L = await this.lib(); if (this.games == null) this.pull(); this.people = await L.friendPeople(); if (this.pick !== 'link' && !this.people.some((p) => p.id === this.pick)) this.pick = this.people.length === 1 ? this.people[0].id : null; } catch (e) { this.people = []; this.err = e.message; }
      if (this.view === 'new') this.draw(); return;
    }
    if (a === 'who') { this.pick = v; this.draw(); return; }
    if (a === 'count' || a === 'time') { this.cfg[a] = +v; this.saveCfg(); this.draw(); return; }
    if (a === 'level' && LEVELS[v]) { this.cfg = cleanCfg({ ...this.cfg, level: v }); this.saveCfg(); this.draw(); return; }
    if (a === 'limit') { this.L.setLimit(+v); this.L.LIMIT = +v; this.draw(); return; }
    if (a === 'share') { this.said = this.L.sharedSaid(await this.L.shareLink(this.url, `📝 ${me()} wants to team up in Letter Lists!`)); this.draw(); return; }
    if (a === 'relink') { await this.L.shareLink(this.L.linkFor(v), `📝 ${me()} wants to team up in Letter Lists!`); return; }
    if (a === 'unlink') { await this.L.cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'create' && this.pick && this.pick !== 'link') {   // 🔁 a match with them already: pick it up
      const cur = this.L.M.matchWith((this.games || []).filter((g) => this.ok(g)), this.pick);
      if (cur) { this.pick = null; if (cur.status === 'active') return this.openGame(cur.id); this.row = cur; return this.next(cleanCfg(this.cfg)); }
    }
    if (a === 'create') {
      const cfg = cleanCfg(this.cfg), state = { v: 1, cfg, rs: makeRounds(cfg), c: [0, 0], r: [], sc: 0, tot: 0, match: this.L.M.newMatch() }, to = this.pick, summary = `${me()} wants to team up: same letter, same list!`;
      if (to === 'link') {   // 🔗 whoever opens it gets the same lists
        const url = await this.work(() => this.L.makeLink({ game: GAME, label: LABEL, state, summary }));
        if (url) { this.url = url; this.said = ''; this.pick = null; this.view = 'sent'; this.draw(); } return;
      }
      if (!to) return;
      const row = await this.work(() => this.L.createGame({ game: GAME, label: LABEL, players: [this.o.me(), to], turn: to, state, summary }));
      if (row) { this.games = [row, ...(this.games || [])]; await this.openGame(row.id); }
      return;
    }
    if (a === 'play') { this.just = null; if (this.kept(this.row.id, this.mine.filter((x) => x.d).length).d) this.openGame(this.row.id); else this.play(); return; }
    if (a === 'easy') { const on = localStorage.getItem(EASY) !== '1'; try { localStorage.setItem(EASY, on ? '1' : '0'); } catch (e) { /* */ } this.listKey = ''; this.playDraw(true); return; }
    if (a === 'choose') { const i = parseInt(v, 10), w = v.slice(v.indexOf('|') + 1), p = this.now; if (!p || !this.live()) return; this.typed(i, E.norm(p.a[i]) === E.norm(w) ? '' : w); const inp = this.el.querySelector(`[data-lld-ans="${i}"]`); if (inp) inp.value = p.a[i]; this.chips(i); return; }
    if (a === 'done') {
      if (!this.sure) { this.sure = true; const b = this.el.querySelector('[data-lld=done]'); if (b) b.textContent = '✅ Sure? Tap again'; clearTimeout(this.sureT); this.sureT = setTimeout(() => { this.sure = false; const x = this.el.querySelector('[data-lld=done]'); if (x) x.textContent = '✅ Done'; }, 3000); return; }
      this.sure = false; this.finish(); return;
    }
    if (a === 'bell') { try { this.push = await this.L.notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'hide') { const id = this.row.id; await this.L.hideGame(id).catch(() => {}); this.games = (this.games || []).filter((g) => g.id !== id); this.close(); return; }
    if (a === 'next') { this.next(); return; }
    if (a === 'quit') { this.ending = true; this.draw(); return; }
    if (a === 'end2') { await this.work(async () => { await this.L.M.endMatch(this.row); const d = await this.rpc({ p_id: this.row.id }); this.got(d); this.ending = false; }); this.pull(); return; }
    if (a === 'keep') { this.ending = false; this.draw(); return; }
    if (a === 'quit2') {
      await this.work(async () => {
        const d = await this.rpc({ p_id: this.row.id }); this.got(d); this.ending = false; if (d.game.status !== 'active') return;
        this.row = await this.L.makeMove(d.game, { state: { ...d.game.state, quit: this.seat() }, done: true, winners: [], resign: true, summary: `${me()} stopped the challenge.` });
      });
      this.draw();
    }
  }
  async openGame(id) {
    if (this.just?.id !== id || this.view !== 'game') this.just = null;
    this.err = ''; this.row = null; this.ending = false; this.view = 'game'; this.draw(); this.el.querySelector('.lld-body').scrollTop = 0;
    try {
      await this.lib(); if (this.games == null) this.pull();
      let d = await this.rpc({ p_id: id }); if (this.view !== 'game') return; this.got(d);
      history.replaceState(null, '', `${location.pathname}?g=${id}`);
      // a round whose time ran out while I was away (or that I finished without internet) is over now
      const n = this.mine.filter((x) => x.d).length, x = this.mine[n], kept = this.kept(id, n);
      if (x && d.game.status === 'active' && (kept.d || this.endsAt(x) <= Date.now())) {
        d = await this.rpc({ p_id: id, p_n: n, p_answers: this.packed(n, kept.a || x.a), p_done: true }); this.keep(id, n, null); this.got(d); this.tell(n, d);
        if (d.game.status === 'done' && this.mt(d.game)) this.got1(await this.newRound(d.game).catch(() => null));
      }
      this.L.notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {});
    } catch (e) { this.err = e.message; }
    if (this.view === 'game') this.draw();
  }
  async look() {
    const r = this.row; if (!r || this.busy) return;
    try { const d = await this.rpc({ p_id: r.id }); if (this.view === 'game' && this.row?.id === r.id && !this.busy && d.game.version > this.row.version) { this.got(d); this.draw(); if (d.game.status === 'done') this.pull(); } } catch (e) { /* later */ }
  }
  // Tell the friend (🔔) when a round shows to them, or when I've finished everything
  tell(n, d) { const st = d.game.state; if (d.game.status === 'done' || (st.r?.length || 0) > (this.before || 0) || n === this.rounds(d.game) - 1) this.L.notifyMove(d.game.id); }

  // ---- a round
  endsAt(x) { return x.s + this.skew + E.GO_DELAY + this.row.state.cfg.time * 1000; }
  cats(n) { return this.row.state.rs[n].c.map(catOf); }
  // My answers as the database takes them: [{ a, k }] for each category
  packed(n, a = []) { const R = this.row.state.rs[n]; return this.cats(n).map((c, i) => ({ a: String(a[i] || '').slice(0, 40), k: keys(c, R.L, a[i]) })); }
  // Answers the database may not have yet: { '<challenge>.<round>': { a: [answers], d: finished } }
  kept(id, n) { const m = load(KEPT) || this.mem || {}; return m[`${id}.${n}`] || { a: [] }; }
  keep(id, n, x) { const m = load(KEPT) || this.mem || {}; if (x) m[`${id}.${n}`] = x; else delete m[`${id}.${n}`]; this.mem = m; try { localStorage.setItem(KEPT, JSON.stringify(m)); } catch (e) { /* private mode */ } }
  // The start goes to the database first (that's when the clock starts), then the letter rolls
  async play() {
    const n = this.mine.filter((x) => x.d).length, d = await this.work(() => this.rpc({ p_id: this.row.id, p_n: n })); if (!d) return;
    this.got(d);
    const x = this.mine[n]; if (!x || x.d || d.game.status !== 'active') { this.draw(); return; }
    if (this.endsAt(x) <= Date.now()) { this.openGame(this.row.id); return; }
    if (!this.counted?.has(this.row.id)) { (this.counted ||= new Set()).add(this.row.id); window.jgUsage?.start('duel'); }
    const kept = this.kept(this.row.id, n).a || [], a = this.cats(n).map((_, i) => String(kept[i] ?? x.a?.[i] ?? ''));
    this.now = { id: this.row.id, n, a, sent: JSON.stringify(x.a || []), goAt: x.s + this.skew + E.GO_DELAY, endsAt: this.endsAt(x), rolled: false };
    this.view = 'play'; this.ending = false; this.sure = false; this.listKey = ''; this.playDraw(true);
    clearInterval(this.tick); this.tick = setInterval(() => this.clock(), 250);
  }
  live() { const p = this.now; return !!p && Date.now() >= p.goAt && Date.now() < p.endsAt; }
  easy() { return localStorage.getItem(EASY) === '1'; }
  seed(i) { let h = 0; for (const ch of `${this.now.id}|${this.now.n}|${i}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
  playDraw(full) {
    const p = this.now; if (!p) return; const R = this.row.state.rs[p.n], cats = this.cats(p.n), rolling = Date.now() < p.goAt, live = this.live(), ez = this.easy(), RR = this.rounds();
    if (full || !this.el.querySelector('.lld-list')) {
      this.el.innerHTML = `<div class="lld-top"><button class="icon" data-lld="close" aria-label="Back">☰</button><b id="lldMsg"></b><span style="width:52px"></span></div>
        <div class="lld-bar"><div class="tile" id="lldTile">${rolling ? '?' : esc(R.L)}</div><div class="clock" id="lldClock"><div class="t"><span id="lldLeft">${fmt(this.row.state.cfg.time * 1000)}</span><small>🤝 with ${esc(this.them().name)}${this.mt() ? ` · Round ${this.num()}` : RR > 1 ? ` · Round ${p.n + 1} of ${RR}` : ''}</small></div><div class="tbar"><i id="lldBar" style="width:100%"></i></div></div>
        <button class="btn ${ez ? 'go' : 'gray'} small" data-lld="easy" aria-label="Easy mode">👶 Easy${ez ? ' ✓' : ''}</button><button class="btn go" data-lld="done" ${live ? '' : 'disabled'}>✅ Done</button></div>
        <div class="lld-body"><div class="lld-list ${rolling ? 'wait' : ''}" id="lldList"></div></div>`;
      this.el.hidden = false; this.el.dataset.view = 'play';
    }
    const key = `${p.id}|${p.n}|${live}|${ez}`;
    if (key !== this.listKey) {
      this.listKey = key;
      this.el.querySelector('#lldList').innerHTML = cats.map((c, i) => {
        const ch = ez && live ? E.choices(c, R.L, this.seed(i)) : [];
        const chips = ch.length ? `<div class="chips" data-chips="${i}">${ch.map((x) => `<button class="chip ${E.norm(p.a[i]) === E.norm(x.w) ? 'on' : ''}" data-lld="choose" data-v="${i}|${esc(x.w)}">${esc(x.w)}</button>`).join('')}</div>` : '';
        return `<div class="cat"><div class="ch"><span class="num">${i + 1}</span><span>${esc(c.emoji)} ${esc(c.name)}</span></div><input data-lld-ans="${i}" value="${esc(p.a[i] || '')}" maxlength="40" placeholder="${live ? `${esc(R.L)}…` : ''}" autocomplete="off" autocapitalize="words" enterkeyhint="${i < cats.length - 1 ? 'next' : 'done'}" ${live ? '' : 'readonly'}>${chips}</div>`;
      }).join('');
      this.el.querySelector('#lldList').classList.toggle('wait', rolling);
      const done = this.el.querySelector('[data-lld=done]'); if (done) done.disabled = !live;
    }
    this.clock();
  }
  chips(i) { const p = this.now; this.el.querySelectorAll(`[data-chips="${i}"] .chip`).forEach((b) => { const w = b.dataset.v.slice(b.dataset.v.indexOf('|') + 1); b.classList.toggle('on', E.norm(w) === E.norm(p.a[i])); }); }
  clock() {
    const p = this.now; if (!p || this.view !== 'play') { clearInterval(this.tick); return; }
    const now = Date.now(), rolling = now < p.goAt, left = p.endsAt - now, total = this.row.state.cfg.time * 1000, tile = this.el.querySelector('#lldTile'), L = this.row.state.rs[p.n].L;
    if (!tile) return;
    if (rolling) { tile.classList.add('roll'); tile.textContent = E.EASY_LETTERS[Math.floor(Math.random() * E.EASY_LETTERS.length)]; }
    else if (!p.rolled) { p.rolled = true; tile.classList.remove('roll'); tile.textContent = L; tile.classList.remove('pop'); void tile.offsetWidth; tile.classList.add('pop'); this.playDraw(); this.el.querySelector('[data-lld-ans="0"]')?.focus({ preventScroll: true }); }
    this.el.querySelector('#lldLeft').textContent = fmt(rolling ? total : left);
    this.el.querySelector('#lldBar').style.width = `${rolling ? 100 : Math.max(0, Math.min(100, (100 * left) / total))}%`;
    this.el.querySelector('#lldClock').classList.toggle('hurry', !rolling && left < 10000);
    const filled = p.a.filter((x) => E.norm(x)).length, msg = rolling ? '🎲 Rolling the letter…' : `✍️ Words that start with <b>${esc(L)}</b> · ${filled}/${p.a.length}`;
    const m = this.el.querySelector('#lldMsg'); if (m && m.innerHTML !== msg) m.innerHTML = msg;
    if (!rolling && left <= 0) this.finish();
  }
  // Every change is kept on this device at once, and goes to the database a few seconds later
  typed(i, val) {
    const p = this.now; if (!p || !this.live()) return;
    p.a[i] = String(val).slice(0, 40); this.keep(p.id, p.n, { a: p.a }); this.chips(i); this.clock();
    clearTimeout(this.ft); this.ft = setTimeout(() => this.flush(), 5000);
  }
  flush() {
    const p = this.now; clearTimeout(this.ft); if (!p || this.view !== 'play') return; const s = JSON.stringify(p.a); if (s === p.sent) return;
    this.rpc({ p_id: p.id, p_n: p.n, p_answers: this.packed(p.n, p.a) }).then(() => { p.sent = s; }).catch(() => { /* finish() or the next change sends them */ });
  }
  // ☰: back to the challenge, with the clock still running
  away() { this.flush(); const p = this.now; this.now = null; clearInterval(this.tick); this.view = 'game'; if (p) this.openGame(p.id); }
  async finish() {
    const p = this.now; if (!p) return; this.now = null; clearInterval(this.tick); clearTimeout(this.ft); clearTimeout(this.sureT);
    document.activeElement?.blur?.(); this.keep(p.id, p.n, { a: p.a, d: true }); this.before = this.row.state.r?.length || 0;
    this.view = 'game';
    await this.work(async () => { const d = await this.rpc({ p_id: p.id, p_n: p.n, p_answers: this.packed(p.n, p.a), p_done: true }); this.keep(p.id, p.n, null); if (this.row?.id === p.id) { this.got(d); this.tell(p.n, d); if ((d.game.state.r?.length || 0) > this.before && d.game.status === 'active') this.just = { id: p.id, n: d.game.state.r.length - 1 }; } if (d.game.status === 'done' && this.mt(d.game)) this.newRound(d.game).then((r) => { this.got1(r); this.redraw(); }).catch(() => {}); });
    if (this.err && this.row?.id === p.id && this.view === 'game') { this.err = `Your answers are safe on this device, but they haven’t been sent yet. ${this.err}`; this.draw(); clearTimeout(this.rt); this.rt = setTimeout(() => { if (this.view === 'game' && this.row?.id === p.id) this.openGame(p.id); }, 10000); }
    this.el.querySelector('.lld-body') && (this.el.querySelector('.lld-body').scrollTop = 0);
  }
}
