// 📬 Take turns: Draw & Guess for two friends, played whenever you can (on top of pinochle/js/async.js, game 'draw-guess').
// You draw a word and send it. Your friend opens it and has a minute to guess (the clock keeps going if they leave),
// then draws one back. You score together: ⭐ points for fast guesses and 🔥 how many in a row. The rules are in turns.js.
//
// game.js makes one: new TakeTurns({ words, tool, saveTool, signIn(why), inMenu() }), puts tt.card() in a <div data-dgt>
// on the start screen, calls tt.start() once the account is known, and tt.open(id) for a ?g=<id> link.
import * as T from './turns.js';
import { Pad, COLORS, SIZES } from './pad.js';
import { shapeRow, bucketBtn, swatches, shapesIcon } from '../pinochle/js/shapes.js';
import { account } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars } from '../pinochle/js/avatar.js';
import { listGames, getGame, createGame, makeMove, friendPeople, hideGame, watchGames, notifications, setBadge, timeLeft, LIMIT, setLimit, makeLink, myLinks, cancelLink, shareLink, linkFor } from '../pinochle/js/async.js';
import { challengesHTML, recent, themLink, limitHTML, linkPickHTML, linkRowsHTML, linkSentHTML, sharedSaid, lateText } from '../pinochle/js/rivals.js';
import { guestNote } from '../pinochle/js/guest.js';

const GAME = 'draw-guess', LABEL = '🎨 Draw & Guess';
const LEVELS = [['easy', '🙂 Easy'], ['medium', '😎 Medium'], ['hard', '🤯 Hard'], ['mix', '🎲 Mix']];
const DRAFT = (id) => `drawGuess.turnDraft.${id || 'new'}`, PEND = 'drawGuess.turnPending';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const secs = (ms) => `${Math.max(1, Math.round(ms / 1000))} sec`;
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const keep = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
const INTRO = '<p>Draw a picture and send it to a friend. They get a minute to guess it, then draw one back for you. You score together, so see how many you can get in a row!</p>';
const CSS = `.dgt{position:fixed;inset:0;z-index:20;overflow:auto;background:linear-gradient(160deg,#3f2a8a,#1a1040);padding:calc(10px + env(safe-area-inset-top)) 12px calc(30px + env(safe-area-inset-bottom));-webkit-user-select:none;user-select:none}
.dgt .in{max-width:760px;margin:0 auto;text-align:center}.dgt h2{font-size:28px;line-height:1.15;margin:8px 0}.dgt h3{margin:14px 0 6px}.dgt p{margin:8px 0}
.dgt .wide{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;margin-top:10px}.dgt .err{background:#ffe3e3;color:#8a1c1c;border-radius:14px;padding:10px;font-weight:700}
.dgt .vs{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;margin:10px 0}.dgt .vs>div,.dgt .vs>a{display:grid;justify-items:center;gap:4px;font-weight:800;overflow-wrap:anywhere;color:#fff}
.dgt .face{width:64px;height:64px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:40px}.dgt .face svg,.dgt .face img{width:100%;height:100%}
.dgt .fire{font-size:34px;font-weight:900;line-height:1}.dgt .fire small{display:block;font-size:14px;font-weight:700;color:var(--muted)}
.dgt .facts{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:6px 0}.dgt .facts span{background:rgba(0,0,0,.25);border-radius:12px;padding:6px 10px;font-weight:700;font-size:16px}
.dgt .box{background:rgba(0,0,0,.22);border-radius:18px;padding:12px;margin:10px 0}.dgt .box.good{background:rgba(43,182,115,.3)}.dgt .box.miss{background:rgba(255,107,107,.22)}
.dgt .pic{position:relative;width:100%;max-width:340px;aspect-ratio:4/3;margin:8px auto 0;background:#fff;border-radius:14px;overflow:hidden}.dgt .pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.dgt .pad{margin:0 auto;max-width:calc((100dvh - 320px) * 4 / 3)}.dgt.guessing .pad{max-width:calc((100dvh - 330px) * 4 / 3)}
.dgt .hist{text-align:left;margin-top:10px}.dgt .hist div{display:flex;gap:8px;align-items:center;padding:8px 10px;border-top:2px solid rgba(255,255,255,.08);font-size:17px}.dgt .hist b{flex:1}
.dgt .topline{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}.dgt .topline .tag{font-weight:800;font-size:18px;text-align:left;flex:1;min-width:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dgt .topline .secret{font-size:24px}.dgt .topline .btn{flex:none}
.dgt .clock{font-weight:900;font-size:22px;background:rgba(0,0,0,.3);border-radius:12px;padding:6px 12px;font-variant-numeric:tabular-nums}.dgt .clock.low{background:var(--bad)}
.dgt .wrongs{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0;min-height:10px}.dgt .wrongs span{background:rgba(255,255,255,.12);border-radius:10px;padding:4px 10px;font-weight:700;text-decoration:line-through;text-decoration-color:rgba(255,107,107,.8)}
.dgt .blanks{align-items:flex-end}.dgt .blanks .cnt{height:auto;padding-bottom:6px}.dgbox .wide{display:flex;align-items:center;justify-content:center;width:100%;margin-top:10px}.dgt .close{color:#ffe066;font-weight:900;font-size:20px;min-height:26px}.dgt .tools{margin:8px auto 0;max-width:760px}
.dgt .words{display:flex;flex-direction:column;gap:12px;max-width:520px;margin:14px auto}.dgt .words .btn{min-height:72px;font-size:26px;text-transform:capitalize}
.dgt .hint{color:var(--muted);font-size:15px}.dgbox{background:rgba(0,0,0,.22);border-radius:18px;padding:12px;margin:14px 0;text-align:left}.dgbox h3{margin:0 0 6px;text-align:center}.dgbox p{margin:6px 0}
.dgbox .jgch-row,.dgt .jgch-row{background:rgba(255,255,255,.1)}.dgbox .jgch-row.hot{background:#ffe066;color:#2f1f63}
@media (max-width:500px){.dgt h2{font-size:24px}.dgt .clock{font-size:19px}.dgt .words .btn{font-size:22px}.dgt .topline .secret{font-size:20px;padding:2px 10px}.dgt .topline .btn{font-size:17px;padding:0 12px}}`;

export class TakeTurns {
  constructor(o) {
    this.o = o; this.games = null; this.links = null; this.row = null; this.view = ''; this.err = ''; this.busy = false; this.push = 'off';
    this.pick = null; this.people = null; this.lv = load('drawGuess.turnLevel') || 'easy'; this.pics = [];
    if (!document.getElementById('dgtCss')) { const s = document.createElement('style'); s.id = 'dgtCss'; s.textContent = CSS; document.head.append(s); }
    this.el = document.createElement('div'); this.el.className = 'dgt'; this.el.hidden = true; this.el.setAttribute('role', 'dialog'); document.body.append(this.el);
    // The drawing tools use the page's own data-a buttons: inside this screen they are handled here, not by game.js
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || !this.el.contains(b)) return; e.stopPropagation(); if (!b.disabled) this.toolTap(b.dataset.a, b.dataset.v); });
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b && !b.disabled) this.tap(b.dataset.t, b.dataset.v); });
    this.el.addEventListener('submit', (e) => { if (e.target.id !== 'dgtForm') return; e.preventDefault(); this.guess(); });
    const away = () => this.keepDraft(); addEventListener('pagehide', away); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') away(); });
    onAvatars(() => { if (this.view === 'game' || this.view === 'new') this.draw(); else this.redrawCard(); });
  }
  get me() { return account.user?.id || null; }
  seat(g = this.row) { return g ? g.players.findIndex((p) => p.id === this.me) : -1; }
  them(g = this.row) { return g.players[1 - this.seat(g)]; }
  face(id) { return `<span class="face">${avatarHTML(id, '🙂')}</span>`; }
  my(g = this.row) { return g.status === 'active' && g.turn === this.me; }

  // ---------------------------------------------------------------- the start screen's 📬 box
  card() {
    if (!this.me) return `<h3>📬 Take turns with a friend</h3>${INTRO}<button class="btn wide" data-t="sign">🔑 Sign in to play with a friend</button>`;
    const L = (this.games || []).filter((g) => g.state?.v === 1 && g.players?.length === 2), act = L.filter((g) => g.status === 'active');
    const items = [...act.filter((g) => this.my(g)), ...act.filter((g) => !this.my(g)), ...recent(L)].map((g) => {
      const S = g.state, k = this.seat(g), them = g.players[1 - k], my = this.my(g), done = g.status === 'done', step = T.step(S, k, my);
      return { id: g.id, them, hot: my, left: timeLeft(g), go: done ? '👀 See' : step === 'guess' ? '🖼️ Guess' : my ? '✏️ Draw' : '⏳ Waiting',
        note: done ? `🏁 Over · best streak ${S.best || 0}` : step === 'guess' ? `${esc(them.name)} drew you something!` : my ? 'Your turn to draw' : `${esc(them.name)}’s turn`,
        rec: done ? `⭐ ${S.pts || 0} points together` : `🔥 ${S.st || 0} in a row · ⭐ ${S.pts || 0} points together` };
    });
    wantAvatars([...new Set(items.map((i) => i.them.id))]);
    const old = this.games == null || this.games.length > 0;
    return `<h3>📬 ${old ? 'Take turns' : 'Take turns with a friend'}</h3>${old ? '' : INTRO}${this.err && this.el.hidden ? `<p class="note">${esc(this.err)}</p>` : ''}${challengesHTML(items, { attr: 't', face: (id) => avatarHTML(id, '🙂') })}${linkRowsHTML(this.links, 't')}<button class="btn ${act.some((g) => this.my(g)) ? 'gray' : 'go'} wide" data-t="new">📬 New challenge</button>`;
  }
  redrawCard() { for (const e of document.querySelectorAll('[data-dgt]')) e.innerHTML = this.card(); }
  async pull() {
    if (!this.me) return;
    try { [this.games, this.links] = await Promise.all([listGames(GAME), myLinks(GAME)]); this.err = ''; setBadge(this.games.filter((g) => this.my(g)).length); } catch (e) { this.err = e.message; }
    this.redrawCard();
  }
  async start() {
    if (!this.me) { this.games = null; this.redrawCard(); return; }
    await this.pull();
    this.stopWatch ||= watchGames(() => this.check(), null, { live: false });   // a look every 20 seconds while the page shows: no live connection
    const q = new URLSearchParams(location.search), who = q.get('challenge');
    if (who) { history.replaceState(null, '', location.pathname); this.pick = who; this.tap('new'); }   // from a friend's 👤 profile
  }
  reset() { this.games = null; this.links = null; this.close(); this.redrawCard(); }
  // Only asks the database when something here could have changed: the open game (when it's their turn) or the start screen's list
  async check() {
    if (this.busy) return;
    if (this.view === 'game' && this.row && !this.my()) { const id = this.row.id; try { const g = await getGame(id); if (g && this.row?.id === id && g.version > this.row.version && this.view === 'game') { this.row = g; this.draw(); } } catch (e) { /* later */ } }
    else if (this.el.hidden && this.o.inMenu() && document.querySelector('[data-dgt]')) this.pull();
  }

  // ---------------------------------------------------------------- screens
  show(v) { this.stopTimers(); this.view = v; this.el.hidden = false; this.el.classList.toggle('guessing', v === 'guess'); this.draw(); this.el.scrollTop = 0; }
  close() {
    this.stopTimers(); this.killPics(); this.drawPad?.destroy(); this.drawPad = null; this.row = null; this.view = ''; this.el.hidden = true; this.el.innerHTML = '';
    if (/[?&]g=/.test(location.search)) history.replaceState(null, '', location.pathname);
    this.pull();
  }
  stopTimers() { clearInterval(this.tick); clearInterval(this.replay); this.tick = this.replay = 0; }
  killPics() { for (const p of this.pics) p.destroy(); this.pics = []; }
  draw() {
    if (this.view === 'draw' || this.view === 'guess') return;   // those keep their pad: drawTools() and the clock change only parts of them
    this.killPics(); const err = this.err ? `<p class="err" role="alert">${esc(this.err)}</p>` : '';
    const y = this.el.scrollTop;
    this.el.innerHTML = `<div class="in">${this.view === 'new' ? this.newHTML(err) : this.view === 'sent' ? `${linkSentHTML(this.url, this.said, 't')}<button class="btn gray wide" data-t="close">☰ Back</button>`
      : this.view === 'pick' ? this.pickHTML(err) : this.view === 'got' ? this.gotHTML(err) : this.view === 'game' && this.row ? this.gameHTML(err) : `<p>⏳ One moment…</p>${err}<button class="btn gray wide" data-t="close">☰ Back</button>`}</div>`;
    this.el.scrollTop = y; this.mountPics();
  }
  // Little pictures (data-tpic="<which>"): last = the last drawing guessed, mine = the one waiting with them
  mountPics() {
    for (const c of this.el.querySelectorAll('canvas[data-tpic]')) {
      const S = this.row?.state, s = c.dataset.tpic === 'last' ? S?.last?.s : S?.d?.s; if (!s) continue;
      const p = new Pad(c); p.set(T.unpack(s, COLORS)); this.pics.push(p);
    }
  }
  newHTML(err) {
    const P = this.people && [...this.people].sort((a, b) => (b.id === this.pick) - (a.id === this.pick)); if (P) wantAvatars(P.map((p) => p.id));
    const lv = `<h3>📚 Words</h3><div class="seg">${LEVELS.map(([v, n]) => `<button class="${this.lv === v ? 'on' : ''}" data-t="lv" data-v="${v}">${n}</button>`).join('')}</div>`;
    return `<h2>📬 New challenge</h2><p class="soft">You draw first. Then it’s their turn to guess and draw one back.</p>${err}<h3>Who?</h3>${!P ? '<p>⏳ Finding your friends…</p>' : P.length ? P.map((p) => `<button class="jgch-link ${this.pick === p.id ? 'on' : ''}" data-t="who" data-v="${esc(p.id)}" aria-pressed="${this.pick === p.id}"><span class="jgch-av">${avatarHTML(p.id, '🙂')}</span><span>${esc(p.name)}</span><b>${this.pick === p.id ? '✅' : ''}</b></button>`).join('') : '<p>You don’t have any friends here yet. <a href="../#friends" style="color:#ffe066">👥 Add one</a> by their username, or send a link.</p>'}${P ? linkPickHTML(this.pick === 'link', 't') : ''}
      ${P ? `${lv}${limitHTML(LIMIT, 't')}<button class="btn go wide" data-t="first" ${this.pick ? '' : 'disabled'}>✏️ Draw the first one</button>` : ''}<button class="btn gray wide" data-t="close">☰ Back</button>`;
  }
  // Who the drawing is for: a name, or "your friend" for a link
  forName() { return this.target?.row ? this.them(this.target.row).name : this.target?.to === 'link' ? 'your friend' : (this.people || []).find((p) => p.id === this.target?.to)?.name || 'your friend'; }
  pickHTML(err) {
    const d = this.draft;
    return `<h2>✏️ Pick a word to draw</h2><p class="soft">${esc(this.forName())} will have a minute to guess it.</p>${err}<div class="words">${d.ch.map((w, i) => `<button class="btn" data-t="word" data-v="${i}">${esc(w)}</button>`).join('')}</div>
      <button class="btn gray wide" data-t="deal">🔄 Other words</button><button class="btn gray wide" data-t="${this.target?.row ? 'toGame' : 'close'}">☰ Back</button>`;
  }
  gameHTML(err) {
    const g = this.row, S = g.state, k = this.seat(), them = this.them(), n = esc(them.name), done = g.status === 'done', my = this.my(), step = T.step(S, k, my);
    wantAvatars(g.players.map((p) => p.id));
    let head, body = '', btn = '';
    if (done) { head = '🏁 Game over'; body = `<p>${lateText(S, k, them.name) || (S.quit != null ? `${S.quit === k ? 'You' : n} stopped the game.` : '')} You two guessed <b>${S.ok || 0}</b> of ${S.tr || 0} drawings, with a best streak of <b>${S.best || 0}</b>.</p>`; }
    else if (step === 'guess') { const run = S.d.t0 && T.used(S) < T.GUESS_MS; head = run ? '⏱️ Your minute is running!' : `🖼️ ${n} drew you something!`; body = run ? '' : '<p>You get <b>1 minute</b> to guess it once you tap Start. The clock keeps going even if you leave, so pick a good time!</p>';
      btn = `<button class="btn go wide" data-t="guess" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ One moment…' : run ? '▶️ Keep guessing' : '▶️ Start guessing'}</button>`; }
    else if (my) { head = `✏️ Your turn to draw for ${n}`; btn = `<button class="btn go wide" data-t="toPick" ${this.busy ? 'disabled' : ''}>✏️ Draw for ${n}</button>`; }
    else { head = `⏳ ${n}’s turn`; body = S.d?.by === k ? `<p>Your <b>${esc(T.wordOf(S))}</b> is on its way. We’ll let you know when ${n} has guessed it and drawn one back.</p><div class="pic"><canvas data-tpic="mine"></canvas></div>` : `<p>${n} is drawing one for you.</p>`; }
    const L = S.last, lastBox = L && !(step === 'wait' && S.d?.by === k && L.by === 1 - k) ? `<div class="box ${L.ok ? 'good' : 'miss'}"><b>${L.by === k
      ? (L.ok ? `🎉 ${n} guessed your <u>${esc(L.w)}</u> in ${secs(L.ms)}! +${L.pts}` : `😅 ${n} didn’t get your <u>${esc(L.w)}</u> this time.`)
      : (L.ok ? `🎉 You guessed ${n}’s <u>${esc(L.w)}</u> in ${secs(L.ms)}! +${L.pts}` : `😅 ${n}’s drawing was <u>${esc(L.w)}</u>.`)}</b><div class="pic"><canvas data-tpic="last"></canvas></div></div>` : '';
    if (!done && g.deadline) body += `<p class="hint">⏰ ${timeLeft(g)}${my ? ' for your turn' : ` for ${n}’s turn`}.</p>`;
    const hist = (S.h || []).slice().reverse().slice(0, 8).map((x) => `<div><span>${x.ok ? '✅' : '❌'}</span><b>${esc(x.w)}</b><span class="soft">${x.by === k ? 'you drew' : `${n} drew`}${x.ok ? ` · ${secs(x.ms)}` : ''}</span></div>`).join('');
    return `<h2>${head}</h2>${err}<div class="vs"><div>${this.face(this.me)}You</div><div class="fire">🔥 ${S.st || 0}<small>in a row</small></div>${themLink(them, this.face(them.id))}</div>
      <div class="facts"><span>⭐ ${S.pts || 0} points together</span><span>✅ ${S.ok || 0} of ${S.tr || 0} guessed</span><span>🏆 Best streak ${S.best || 0}</span></div>${body}${btn}${lastBox}
      ${!done && !my && ['off', 'install'].includes(this.push) ? '<button class="btn gray wide" data-t="bell">🔔 Tell me when it’s my turn</button>' : ''}
      ${done ? `<button class="btn go wide" data-t="again">🔁 Play ${n} again</button>` : ''}${guestNote()}
      ${hist ? `<div class="hist"><h3 style="text-align:center">🖼️ Drawings so far</h3>${hist}</div>` : ''}
      <button class="btn gray wide" data-t="close">☰ Back</button>${done ? '<button class="btn gray wide" data-t="hide">🗑️ Take off my list</button>' : '<button class="btn gray wide" data-t="quit">🏁 Stop playing</button>'}`;
  }
  gotHTML(err) {
    const S = this.row.state, L = S.last, n = esc(this.them().name), my = this.my();
    return `<h2>${L.ok ? `🎉 You got it! +${L.pts}` : '⏰ Out of time!'}</h2>${err}<div class="box ${L.ok ? 'good' : 'miss'}"><b>It was <u>${esc(L.w)}</u>${L.ok ? `, in ${secs(L.ms)}` : ''}.</b><div class="pic"><canvas data-tpic="last"></canvas></div></div>
      <div class="facts"><span>🔥 ${S.st || 0} in a row</span><span>⭐ ${S.pts || 0} points together</span></div>
      ${this.saved ? `${my ? `<button class="btn go wide" data-t="toPick">✏️ Now draw one for ${n}</button>` : ''}` : `<button class="btn go wide" data-t="resend" ${this.busy ? 'disabled' : ''}>${this.busy ? '⏳ Saving…' : '🔄 Try again'}</button>`}
      <button class="btn gray wide" data-t="toGame">☰ Back</button>`;
  }

  // ---------------------------------------------------------------- drawing
  drawTools() { const t = this.o.tool, sz = SIZES.map((s, i) => `<button class="tool ${!t.eraser && !t.bucket && t.size === s ? 'on' : ''}" data-a="size" data-v="${s}" aria-label="Brush size"><span class="dot" style="width:${[8, 16, 26][i]}px;height:${[8, 16, 26][i]}px"></span></button>`).join('');
    return `${shapeRow(t)}${swatches(COLORS, t)}<button class="tool ${!t.shape && !t.eraser && !t.bucket ? 'on' : ''}" data-a="pen" aria-label="Pencil">✏️</button>${sz}<button class="tool ${t.shape && !t.eraser && !t.bucket ? 'on' : ''}" data-a="shapes" aria-label="Shapes">${shapesIcon}</button>${bucketBtn(t)}<button class="tool ${t.eraser ? 'on' : ''}" data-a="eraser" aria-label="Eraser">🧽</button><button class="tool" data-a="undo" aria-label="Undo">↩️</button><button class="tool" data-a="clear" aria-label="Clear">🗑️</button>`; }
  setTool(change) {
    const t = Object.assign(this.o.tool, change); this.o.saveTool();
    if (this.drawPad) Object.assign(this.drawPad, { color: t.color, size: t.size, eraser: t.eraser, shape: t.shape, bucket: !!t.bucket });
    const box = this.el.querySelector('#dgtTools'); if (box) box.innerHTML = this.drawTools();
  }
  toolTap(a, v) {
    const t = this.o.tool, p = this.drawPad;
    if (a === 'color') this.setTool({ color: v, eraser: false });
    else if (a === 'size') this.setTool({ size: +v, eraser: false, bucket: false });
    else if (a === 'shapes') this.setTool({ shape: t.shape && !t.eraser && !t.bucket ? null : t.shape || 'oval', eraser: false, bucket: false });
    else if (a === 'shape') this.setTool({ shape: v, eraser: false, bucket: false });
    else if (a === 'pen') this.setTool({ shape: null, eraser: false, bucket: false });
    else if (a === 'bucket') this.setTool({ bucket: !t.bucket || t.eraser, eraser: false });
    else if (a === 'more') this.setTool({ more: !t.more });
    else if (a === 'eraser') this.setTool({ eraser: !t.eraser });
    else if (a === 'undo') p?.emit({ k: 'u' });
    else if (a === 'clear') p?.emit({ k: 'x' });
  }
  openDraw() {
    this.stopTimers(); this.killPics(); this.drawPad?.destroy(); this.view = 'draw'; this.el.hidden = false; this.el.classList.remove('guessing');
    const d = this.draft, n = esc(this.forName());
    this.el.innerHTML = `<div class="in"><div class="topline"><span class="tag">✏️ Draw <span class="secret">${esc(d.w)}</span></span><button class="btn go" data-t="send" id="dgtSend">✅ Send to ${n}</button></div>
      ${this.err ? `<p class="err">${esc(this.err)}</p>` : ''}<div class="pad mine"><canvas></canvas></div><div class="tools" id="dgtTools">${this.drawTools()}</div><p class="hint">No letters or numbers in your drawing!</p>
      <button class="btn gray wide" data-t="${this.target?.row ? 'toGame' : 'close'}">☰ Back <small class="soft">&nbsp;(your drawing is kept)</small></button></div>`;
    const t = this.o.tool;
    this.drawPad = new Pad(this.el.querySelector('canvas'), { mine: true, onOp: () => this.drew() });
    Object.assign(this.drawPad, { color: t.color, size: t.size, eraser: t.eraser, shape: t.shape, bucket: !!t.bucket });
    if (d.s?.length) this.drawPad.set(d.s);
    this.drew(true); this.el.scrollTop = 0;
  }
  drew(first) {
    const p = this.drawPad; if (!p) return; const b = this.el.querySelector('#dgtSend'), empty = p.strokes.every((s) => !s.p) || p.strokes[p.strokes.length - 1]?.clear;
    if (b) b.disabled = !!empty || this.busy;
    if (first) return; clearTimeout(this.draftT); this.draftT = setTimeout(() => this.keepDraft(), 300);
  }
  // The drawing so far stays on the device until it's sent (also when the page closes in the middle)
  keepDraft() { clearTimeout(this.draftT); if (this.draft && this.drawPad && this.view === 'draw') { this.draft.s = this.drawPad.strokes; keep(DRAFT(this.target?.row?.id), this.draft); } }
  async send() {
    const p = this.drawPad, d = this.draft; if (!p || !d || this.busy) return;
    const packed = T.pack(p.strokes, COLORS); if (T.blank(packed)) return;
    this.busy = true; this.err = ''; const b = this.el.querySelector('#dgtSend'); if (b) { b.disabled = true; b.textContent = '⏳ Sending…'; }
    const nm = account.user.name, tg = this.target;
    try {
      if (tg.row) {
        const g = tg.row, k = this.seat(g), S = T.sendDrawing(g.state, k, d.w, packed);
        this.row = await makeMove(g, { state: S, turn: this.them(g).id, summary: `${nm} drew you something. Can you guess it?` });
        keep(DRAFT(g.id), null); this.busy = false; this.drawPad.destroy(); this.drawPad = null; this.watchOne(); this.show('game');
      } else if (tg.to === 'link') {   // 🔗 whoever opens it is seat 0 and guesses first; I'm seat 1
        const S = T.sendDrawing(T.fresh(tg.lv), 1, d.w, packed);
        this.url = await makeLink({ game: GAME, label: LABEL, state: S, summary: `${nm} drew you something. Can you guess it?` });
        keep(DRAFT(null), null); this.busy = false; this.said = ''; this.drawPad.destroy(); this.drawPad = null; this.show('sent');
      } else {
        const S = T.sendDrawing(T.fresh(tg.lv), 0, d.w, packed);
        this.row = await createGame({ game: GAME, label: LABEL, players: [this.me, tg.to], turn: tg.to, state: S, summary: `${nm} drew you something. Can you guess it?` });
        window.jgUsage?.start('duel'); keep(DRAFT(null), null); this.busy = false; this.drawPad.destroy(); this.drawPad = null; this.watchOne(); this.show('game');
      }
    } catch (e) {
      this.busy = false; this.err = e.message; if (e.stale && tg.row) { try { this.row = await getGame(tg.row.id); } catch (x) { /* */ } this.show('game'); return; }
      if (b) { b.disabled = false; b.textContent = `✅ Send to ${this.forName()}`; }
      const box = this.el.querySelector('.err') || Object.assign(document.createElement('p'), { className: 'err' }); box.textContent = `Your drawing hasn’t been sent yet. ${e.message}`; if (!box.isConnected) b?.before(box);
    }
  }
  // A new word to draw: for a game (row), or a new challenge (to: a friend's id or 'link')
  startDrawing(target) {
    this.target = target; const id = target.row?.id; let d = load(DRAFT(id));
    if (!d || !Array.isArray(d.ch) || d.ch.length !== 3) d = { ch: T.choices(this.o.words, target.row?.state.lv || target.lv, target.row?.state.u || []), w: null, s: [] };
    this.draft = d; keep(DRAFT(id), d);
    if (d.w) this.openDraw(); else this.show('pick');
  }

  // ---------------------------------------------------------------- guessing
  async startGuess() {
    const g = this.row, S = g.state; if (!S.d || this.busy) return;
    if (!S.d.t0) {   // the start goes to the database first: that's when the minute starts
      const r = await this.work(() => makeMove(g, { state: T.startGuess(S), turn: this.me, summary: `${account.user.name} is guessing your drawing` })); if (!r) return; this.row = r;
    }
    window.jgUsage?.way?.('duel');
    if (T.used(this.row.state) >= T.GUESS_MS) { this.finish(false, T.GUESS_MS); return; }
    this.openGuess();
  }
  openGuess() {
    this.stopTimers(); this.killPics(); this.view = 'guess'; this.el.hidden = false; this.el.classList.add('guessing');
    const S = this.row.state, n = esc(this.them().name); this.word = T.wordOf(S); this.wrong = []; this.closeMsg = '';
    this.el.innerHTML = `<div class="in"><div class="topline"><span class="tag">🖼️ ${n}’s drawing</span><span class="clock" id="dgtClock"></span></div>
      <div class="pad"><canvas></canvas></div><div class="wordline"><div class="blanks" id="dgtBlanks"></div></div>
      <form class="gbox" id="dgtForm" style="max-width:600px;margin:8px auto 0"><input id="dgtIn" maxlength="30" placeholder="Type your guess" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" aria-label="Your guess"><button class="btn pink" type="submit" aria-label="Guess">➤</button></form>
      <div class="close" id="dgtClose"></div><div class="wrongs" id="dgtWrong"></div><button class="btn gray wide" data-t="giveup">🏳️ I give up</button></div>`;
    this.el.scrollTop = 0;
    const pad = new Pad(this.el.querySelector('canvas')); this.pics.push(pad);
    // 🎬 the drawing appears line by line, like watching it being drawn
    const all = T.unpack(S.d.s, COLORS), total = all.reduce((a, s) => a + (s.p ? s.p.length / 2 : 15), 0), dur = Math.max(1500, Math.min(9000, total * 5)), t0 = Date.now();
    const at = (shown) => { const out = []; let left = shown; for (const s of all) { const c = s.p ? s.p.length / 2 : 15; if (left <= 0) break; if (!s.p || left >= c) out.push(s); else out.push({ ...s, p: s.p.slice(0, Math.max(2, Math.floor(left) * 2)) }); left -= c; } return out; };
    let last = -1; this.replay = setInterval(() => { const f = Math.min(1, (Date.now() - t0) / dur), shown = Math.ceil(total * f); if (shown !== last) { last = shown; pad.set(at(shown)); } if (f >= 1) { clearInterval(this.replay); this.replay = 0; } }, 40);
    const tick = () => {
      const ms = T.used(this.row.state), left = Math.max(0, T.GUESS_MS - ms), c = this.el.querySelector('#dgtClock'); if (!c) return;
      c.textContent = `⏱️ ${Math.ceil(left / 1000)}`; c.classList.toggle('low', left < 10000);
      const b = T.blanksAt(this.word, ms), key = b.join('|');
      if (key !== this.blankKey) { this.blankKey = key; this.el.querySelector('#dgtBlanks').innerHTML = `${b.map((x) => (x === ' ' ? '<span class="gap"></span>' : `<span>${x ? esc(x) : ''}</span>`)).join('')}<span class="cnt">${b.filter((x) => x !== ' ').length} letters</span>`; }
      if (left <= 0) this.finish(false, T.GUESS_MS);
    };
    this.blankKey = ''; tick(); this.tick = setInterval(tick, 250);
    setTimeout(() => this.el.querySelector('#dgtIn')?.focus({ preventScroll: true }), 50);
  }
  guess() {
    const inp = this.el.querySelector('#dgtIn'), text = inp?.value.trim(); if (!text || this.view !== 'guess') return;
    inp.value = ''; inp.focus({ preventScroll: true });
    const r = T.checkGuess(this.word, text), ms = T.used(this.row.state);
    if (r === 'right') { this.finish(true, ms); return; }
    this.closeMsg = r === 'close' ? `🔥 So close! “${text}” is one letter off.` : '';
    if (r === 'wrong') this.wrong = [text, ...this.wrong].slice(0, 12);
    this.el.querySelector('#dgtClose').textContent = this.closeMsg;
    this.el.querySelector('#dgtWrong').innerHTML = this.wrong.map((w) => `<span>${esc(w)}</span>`).join('');
  }
  // The minute is over: saved straight away (kept on the device until the database has it)
  async finish(ok, ms) {
    if (this.view === 'got' || !this.row?.state?.d) return;
    this.stopTimers(); const g = this.row, S = T.finishGuess(g.state, ok, ms), n = account.user.name, them = this.them(g).name;
    this.pending = { id: g.id, version: g.version, ok, ms, me: this.me }; keep(PEND, this.pending);
    this.row = { ...g, state: S }; this.saved = false; this.show('got');
    if (ok) this.o.cheer?.();
    await this.save(g, S, ok ? `${n} guessed ${them}’s ${S.last.w}!` : `${n} didn’t get ${them}’s ${S.last.w}`);
  }
  async save(g, S, summary) {
    const r = await this.work(() => makeMove(g, { state: S, turn: this.me, summary }));
    if (r) { this.row = r; this.saved = true; this.pending = null; keep(PEND, null); }
    else if (this.err && /over|isn’t your move|isn't your move/.test(this.err)) { this.pending = null; keep(PEND, null); }
    if (this.view === 'got') this.draw();
  }
  // A guess that finished but wasn't saved (the page closed, or no internet): send it now
  async retry(g) {
    const p = this.pending || load(PEND); if (!p || p.me !== this.me || p.id !== g.id) return g;
    if (g.status !== 'active' || g.turn !== this.me || !g.state.d?.t0) { keep(PEND, null); this.pending = null; return g; }
    try { const S = T.finishGuess(g.state, p.ok, p.ms), r = await makeMove(g, { state: S, turn: this.me, summary: `${account.user.name} ${p.ok ? 'guessed' : 'didn’t get'} ${this.them(g).name}’s ${S.last.w}` }); keep(PEND, null); this.pending = null; return r; } catch (e) { return g; }
  }

  // ---------------------------------------------------------------- buttons
  async work(f) { if (this.busy) return null; this.busy = true; this.err = ''; this.draw(); try { return await f(); } catch (e) { this.err = e.message; if (e.stale && this.row) { try { this.row = await getGame(this.row.id); } catch (x) { /* */ } } return null; } finally { this.busy = false; this.draw(); } }
  async tap(a, v) {
    if (a === 'sign') { this.close(); this.o.signIn('Taking turns needs an account, so your friend can find you.'); return; }
    if (a === 'open') { this.open(v); return; }
    if (a === 'close') { this.keepDraft(); this.close(); return; }
    if (a === 'toGame') { this.keepDraft(); this.drawPad?.destroy(); this.drawPad = null; if (this.row) { this.show('game'); } else this.close(); return; }
    if (a === 'new') { this.err = ''; this.people = null; this.row = null; this.show('new'); try { this.people = await friendPeople(); } catch (e) { this.people = []; this.err = e.message; } if (this.view === 'new') this.draw(); return; }
    if (a === 'who') { this.pick = v; this.draw(); return; }
    if (a === 'lv') { this.lv = v; keep('drawGuess.turnLevel', v); this.draw(); return; }
    if (a === 'limit') { setLimit(+v); this.draw(); return; }
    if (a === 'first') { if (!this.pick) return; this.err = ''; this.startDrawing({ to: this.pick, lv: this.lv }); return; }
    if (a === 'toPick') { if (!this.row || !this.my()) return; this.err = ''; this.startDrawing({ row: this.row }); return; }
    if (a === 'deal') { const tg = this.target; this.draft.ch = T.choices(this.o.words, tg.row?.state.lv || tg.lv, [...(tg.row?.state.u || []), ...this.draft.ch]); keep(DRAFT(tg.row?.id), this.draft); this.draw(); return; }
    if (a === 'word') { this.draft.w = this.draft.ch[+v]; this.draft.s = []; keep(DRAFT(this.target.row?.id), this.draft); this.openDraw(); return; }
    if (a === 'send') { this.send(); return; }
    if (a === 'guess') { this.startGuess(); return; }
    if (a === 'giveup') { if (this.view === 'guess') this.finish(false, T.used(this.row.state)); return; }
    if (a === 'resend') { const p = this.pending; if (!p) return; const g = await getGame(p.id).catch(() => null); if (!g) return; this.row = { ...g, state: T.finishGuess(g.state, p.ok, p.ms) }; const r = await this.work(() => this.retry(g)); if (r) { this.row = r; this.saved = r.state.last && !r.state.d; } this.draw(); return; }
    if (a === 'share') { this.said = sharedSaid(await shareLink(this.url, `🎨 ${account.user.name} drew you something! Can you guess it?`)); this.draw(); return; }
    if (a === 'relink') { await shareLink(linkFor(v), `🎨 ${account.user.name} drew you something! Can you guess it?`); return; }
    if (a === 'unlink') { await cancelLink(v).catch(() => {}); this.pull(); return; }
    if (a === 'bell') { try { this.push = await notifications.enable('turn'); this.err = ''; } catch (e) { this.err = e.message; } this.draw(); return; }
    if (a === 'again') { this.pick = this.them().id; this.lv = this.row.state.lv || this.lv; this.err = ''; this.startDrawing({ to: this.pick, lv: this.lv }); return; }
    if (a === 'hide') { const id = this.row.id; this.close(); await hideGame(id).catch(() => {}); this.pull(); return; }
    if (a === 'quit') { this.el.querySelector('[data-t=quit]').outerHTML = '<p><b>Stop playing? Your streak and points stay on the game.</b></p><button class="btn red wide" data-t="quit2">🏁 Yes, stop</button><button class="btn gray wide" data-t="keep">Keep playing</button>'; return; }
    if (a === 'keep') { this.draw(); return; }
    if (a === 'quit2') { const k = this.seat(), S = { ...structuredClone(this.row.state), quit: k }; delete S.d; const r = await this.work(() => makeMove(this.row, { state: S, done: true, winners: [], resign: true, summary: `${account.user.name} stopped the game` })); if (r) this.row = r; this.draw(); }
  }
  watchOne() { history.replaceState(null, '', `${location.pathname}?g=${this.row.id}`); notifications.status().then((s) => { this.push = s; if (this.view === 'game') this.draw(); }).catch(() => {}); }
  async open(id) {
    this.err = ''; this.row = null; this.show('wait');
    if (!this.me) { this.err = 'Sign in to open this game.'; this.draw(); return; }
    try {
      let g = await getGame(id); if (!g || g.state?.v !== 1 || g.game !== GAME) throw new Error('That game isn’t here any more.');
      g = await this.retry(g); this.row = g; this.watchOne(); this.show('game');
      if (!this.games) this.pull();
      // a minute that ran out while the page was closed
      if (this.my() && T.step(g.state, this.seat(), true) === 'guess' && g.state.d.t0 && T.used(g.state) >= T.GUESS_MS) this.finish(false, T.GUESS_MS);
    } catch (e) { this.err = e.message; this.draw(); }
  }
}
