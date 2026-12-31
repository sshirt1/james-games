// The home page's two shortcuts, under the three ways to play (and on the 🎉 live list, ways.js):
//   🔑 Got a room code?: the box (any form with data-joinbox) finds which game a room code belongs to (stats/supabase/rooms.sql)
//      and goes straight into it. #join (the games' 🔑 Got a room code? link) opens the same thing as a box of its own.
//   🎯 What should we play? (any button with data-q="pick"): pick how many people, how much time and the youngest player's age,
//      and see the games that fit.
// Uses GAMES, byName and the dialog look from index.html. Nothing is loaded or sent until someone taps.
(function () {
  // What each game suits: fits.js (also used by 🗳️ Vote together). A new game needs a line there, or the picker leaves it out.
  const FITS = window.JG_FITS || {};
  const WHO = [[1, 'Just me'], [2, '2'], [3, '3'], [4, '4'], [6, '5–6'], [8, '7–8'], [9, '9+']];
  const TIME = [[0, 'Any'], [10, '10 min'], [20, '20 min'], [30, '30 min'], [99, 'Longer']];
  const AGE = [[0, 'Any'], [4, '4–5'], [6, '6–7'], [8, '8–9'], [10, '10+']];
  const WHERE = [['', 'Any'], ['on', 'One each'], ['pass', 'Sharing one']];

  const CSS = `
.jcin{text-align:center;text-transform:uppercase;letter-spacing:8px;font-weight:900!important;font-size:34px!important}
.jcwatch{display:block;width:100%;min-height:52px;margin-top:10px;border:0;border-radius:16px;background:#e9edf6;color:#1b2a4a;font:inherit;font-size:18px;font-weight:800;cursor:pointer}
.jcin::placeholder{letter-spacing:8px;color:#c3cbdb}
.fbsend[data-state="short"]{background:#adb5bd}
.fbsend[data-state="ok"]{background:#2b8a3e}
.fberr.good{color:#2b8a3e}
.wprow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}
.wprow b{flex:0 0 100%;font-size:17px}
.wpc{min-height:48px;min-width:48px;padding:0 14px;border:3px solid #d6dcea;border-radius:16px;background:#fff;color:#1b2a4a;font:inherit;font-size:17px;font-weight:800;cursor:pointer}
.wpc.on{background:#4c6ef5;border-color:#4c6ef5;color:#fff}
@media (max-width:480px){.wprow{gap:6px;margin-bottom:10px}.wpc{min-height:44px;min-width:0;padding:0 9px;font-size:15px;border-radius:13px;border-width:2px}.wpn{margin-top:10px}}
.wpn{display:flex;align-items:center;gap:12px;margin:16px 0 10px;font-size:19px;font-weight:800}
.wpn span{flex:1}
.wpn button{min-height:52px;padding:0 18px;border:0;border-radius:16px;background:#ffd43b;color:#1b2a4a;font:inherit;font-size:18px;font-weight:800;cursor:pointer}
.wpvote{display:block;margin:0 0 16px;padding:12px 16px;border-radius:18px;background:#2bb673;color:#fff;text-decoration:none;font-size:21px;font-weight:900;text-align:center;box-shadow:0 4px 0 #1d7f50}
.wpvote small{display:block;font-size:15px;font-weight:700;opacity:.9}
.wplist{display:grid;gap:10px}
.wplist .titem{background:#f6f8fc;box-shadow:none;border:3px solid #e4e8f1;min-height:76px;padding:8px 12px}
.wplist .titem .e img{width:40px;height:40px;border-radius:10px;display:block}
.wplist .titem .w span{white-space:normal}
.wplist .titem.pick{border-color:#ffd43b;background:#fff7d6}
`;
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);

  const box = document.createElement('dialog');
  box.className = 'fb';
  box.innerHTML = '<div class="fbhead"><span style="width:56px"></span><h2></h2><button class="fbx" aria-label="Close">✖️</button></div><div class="fbbody"></div>';
  document.body.append(box);
  const title = box.querySelector('h2'), body = box.querySelector('.fbbody');
  box.querySelector('.fbx').onclick = () => box.close();
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  document.addEventListener('click', (e) => { const q = e.target.closest('[data-q]')?.dataset.q; if (q === 'join') openJoin(); else if (q === 'pick') openPick(); });

  /* ───────── 🔑 Join with a code ───────── */
  const nameOf = (folder) => { const g = GAMES.find((x) => x.folder === folder); return g ? `${g.emoji || '🎮'} ${g.name}` : folder; };
  // Look a code up and go there. ui: the form's code box, where to say what's wrong, and its two buttons.
  // The ▶️ Join button shows how far along the code is (data-state): grey while it's short, yellow once all 5 are in,
  // green once the room is found. A full code is looked up once (one tiny read, kept a minute), never on a timer.
  const found = new Map();   // code → { t, r }
  async function lookup(code) {
    const c = found.get(code);
    if (c && Date.now() - c.t < 60e3) return c.r;
    try {
      const cf = await import('./pinochle/js/config.js');
      const res = await fetch(`${cf.SUPABASE_URL}/rest/v1/rpc/jg_room_find`, { method: 'POST', headers: { apikey: cf.SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
      if (!res.ok) return null;
      const r = await res.json();
      if (r?.game) found.set(code, { t: Date.now(), r });
      return r;
    } catch (x) { return null; }
  }
  const real = (r) => r?.game && (r.game === 'vote' || GAMES.some((g) => g.folder === r.game));
  function wire(form, input, say, go, eye) {
    const label = go.textContent;
    let wait = 0;
    const state = (v) => { go.dataset.state = v; };
    const check = () => {
      const v = input.value; clearTimeout(wait); say('');
      if (v.length === 6) { state('ready'); return; }   // a Brain Wager quiz (only the 🔑 Join with a code box takes 6)
      if (v.length !== 5) { state('short'); return; }
      state('ready');
      wait = setTimeout(async () => {
        const r = await lookup(v);
        if (input.value !== v || go.disabled) return;   // typed on, or already going
        if (real(r)) { state('ok'); say(`✅ Found it: ${r.game === 'vote' ? '🗳️ a vote' : nameOf(r.game)}`, true); }
        else if (r) say('No open room has that code yet. Check it with the host.');
      }, 250);
    };
    input.addEventListener('input', () => { const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, +input.maxLength > 0 ? +input.maxLength : 6); if (v !== input.value) input.value = v; check(); });
    check();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = input.value, watch = e.submitter?.value === 'watch';
      if (code.length === 6) { location.href = `brain-wager/?t=${code}`; return; }   // Brain Wager's take-your-time quizzes
      if (code.length !== 5) { say(code ? `That’s ${code.length}. A room code has 5 letters or numbers.` : 'Type the code first.'); input.focus(); return; }
      clearTimeout(wait);
      go.disabled = true; if (eye) eye.disabled = true; go.textContent = '🔍 Finding…'; say('');
      const r = await lookup(code);
      if (real(r)) {
        go.textContent = `Going to ${r.game === 'vote' ? '🗳️ the vote' : nameOf(r.game)}…`;
        location.href = `${r.game}/?${watch && !['vote', 'bingo'].includes(r.game) ? 'watch' : 'join'}=${code}`;   // (those two have no watching)
        return;
      }
      go.disabled = false; if (eye) eye.disabled = false; go.textContent = label;
      say(r ? 'No open room has that code. Check it with the host, and that their room is still open.' : 'Couldn’t look it up. Check your internet and try again.');
    });
  }
  // the boxes on the page (the home page's, and the 🎉 live list's, which ways.js makes with jgJoinBox)
  window.jgJoinBox = (form) => {
    if (!form || form.dataset.wired) return; form.dataset.wired = '1';
    const err = form.querySelector('.jberr');
    wire(form, form.querySelector('input'), (t, good) => { err.textContent = t; err.hidden = !t; err.classList.toggle('good', !!good); }, form.querySelector('.jbgo'), form.querySelector('.jbwatch'));
  };
  document.querySelectorAll('[data-joinbox]').forEach(window.jgJoinBox);
  function openJoin() {
    title.textContent = '🔑 Join with a code';
    body.innerHTML = `<form autocomplete="off"><label for="jc">Type the room code</label>
      <input id="jc" class="jcin" maxlength="6" placeholder="_____" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go">
      <p class="fbhint">The host sees it in their waiting room. You don’t need to know which game it is.</p>
      <p class="fberr" aria-live="polite" hidden></p><button class="fbsend" type="submit">▶️ Join</button><button class="jcwatch" type="submit" value="watch">👀 Just watch</button></form>`;
    const input = body.querySelector('input'), err = body.querySelector('.fberr'), go = body.querySelector('.fbsend');
    wire(body.querySelector('form'), input, (t, good) => { err.textContent = t; err.hidden = !t; err.classList.toggle('good', !!good); }, go, body.querySelector('.jcwatch'));
    if (!box.open) box.showModal();
    input.focus();
  }
  // 🔑 Got a room code? in the games comes here (#join)
  const fromHash = () => { if (location.hash === '#join') { history.replaceState(null, '', location.pathname + location.search); openJoin(); } };
  addEventListener('hashchange', fromHash); fromHash();

  /* ───────── 🎯 What should we play? ───────── */
  const KEY = 'jamesGames.picker';
  let f = { who: 2, time: 0, age: 0, where: '' }, lucky = '';
  try { f = { ...f, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* */ }
  const minutes = (g) => { const l = window.JG_LENGTHS?.[g.folder]; return l && l.n >= 3 && l.minutes > 0 ? l.minutes : FITS[g.folder].min; };
  const holds = (r) => !!r && (f.who === 9 ? r[1] >= 9 : r[0] <= f.who && r[1] >= (f.who === 6 ? 5 : f.who === 8 ? 7 : f.who));
  function fits(g) {
    const x = FITS[g.folder]; if (!x) return false;
    if (f.who === 1 ? !x.solo : !((f.where !== 'pass' && holds(x.on)) || (f.where !== 'on' && holds(x.pass)))) return false;
    const m = minutes(g);
    if (f.time === 99 ? m <= 30 : f.time && m > f.time * 1.2) return false;   // 10 min: up to 12
    return !f.age || f.age === 10 || x.age <= f.age + 1;
  }
  function tags(g) {
    const x = FITS[g.folder], t = [];
    if (x.on) t.push(`🌐 Online ${x.on[0]}–${x.on[1]}`);
    if (x.pass) t.push('🤝 One device');
    if (x.solo) t.push('🙂 Solo');
    const m = minutes(g);
    t.push(`⏱️ ${m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5} min`, `${x.age}+`);
    return t.join(' · ');
  }
  function openPick() { lucky = ''; title.textContent = '🎯 What should we play?'; drawPick(); if (!box.open) box.showModal(); box.scrollTop = 0; }
  function drawPick() {
    const chips = (k, label, opts) => `<div class="wprow"><b>${label}</b>${opts.map(([v, t]) => `<button type="button" class="wpc${f[k] === v ? ' on' : ''}" data-k="${k}" data-v="${v}" aria-pressed="${f[k] === v}">${t}</button>`).join('')}</div>`;
    const list = GAMES.filter(fits).sort(byName);
    if (lucky && !list.some((g) => g.folder === lucky)) lucky = '';
    if (lucky) list.sort((a, b) => (b.folder === lucky) - (a.folder === lucky));
    body.innerHTML = '<a class="wpvote" href="vote/">🗳️ Vote together<small>Send a link: everyone votes, and the winning game starts for all of you</small></a>'
      + chips('who', '👥 How many people?', WHO) + (f.who > 1 ? chips('where', '📱 Devices', WHERE) : '')
      + chips('time', '⏱️ How much time?', TIME) + chips('age', '🎂 Youngest player', AGE)
      + `<div class="wpn"><span aria-live="polite">${list.length ? `${list.length} ${list.length === 1 ? 'game fits' : 'games fit'}` : 'No game fits all of that. Try more time or another choice.'}</span>${list.length > 1 ? '<button type="button" data-lucky>🎲 Pick for us</button>' : ''}</div>
      <div class="wplist">${list.map((g) => `<a class="titem${g.folder === lucky ? ' pick' : ''}" href="${g.folder}/"><span class="e">${g.icon ? `<img src="${g.icon}" alt="">` : g.emoji}</span>
        <span class="w"><b>${g.folder === lucky ? '🎲 ' : ''}${esc(g.name)}</b><span>${tags(g)}</span></span><span class="go">Play ▶</span></a>`).join('')}</div>`;
  }
  body.addEventListener('click', (e) => {
    const c = e.target.closest('[data-k]');
    if (c) {
      const k = c.dataset.k; f[k] = k === 'where' ? c.dataset.v : Number(c.dataset.v); lucky = '';
      try { localStorage.setItem(KEY, JSON.stringify(f)); } catch (x) { /* */ }
      drawPick();
    } else if (e.target.closest('[data-lucky]')) {
      const list = GAMES.filter(fits).filter((g) => g.folder !== lucky);
      lucky = list[Math.floor(Math.random() * list.length)].folder;
      drawPick();
      body.querySelector('.titem.pick')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  window.jgPicker = { FITS, fits: (o) => { f = { ...f, ...o }; return GAMES.filter(fits).map((g) => g.folder); } };   // for tests
})();
