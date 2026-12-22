// The home page's two shortcuts under the search box:
//   🔑 Join with a code: finds which game a room code belongs to (stats/supabase/rooms.sql) and goes straight into it.
//   🎯 What should we play?: pick how many people, how much time and the youngest player's age, and see the games that fit.
// Uses GAMES, byName and the dialog look from index.html. Nothing is loaded or sent until someone taps.
(function () {
  // What each game needs. on: [fewest, most] people online, each on their own device. pass: the same, sharing one device.
  // solo: fun alone (against the computer, or a one-player game). min: a usual game in minutes (real games' average is
  // used instead once there is one, JG_LENGTHS). age: the youngest it suits (a guess to adjust, not a rule).
  // A new game needs a line here, or the picker leaves it out.
  const FITS = {
    'bingo': { on: [2, 190], min: 15, age: 5 },
    'brain-wager': { solo: 1, on: [2, 12], min: 15, age: 9 },
    'capture-the-flag': { solo: 1, on: [2, 4], min: 25, age: 8 },
    'casino': { solo: 1, on: [2, 4], min: 20, age: 8 },
    'charge-rush': { solo: 1, min: 5, age: 4 },
    'chinese-patience': { solo: 1, on: [2, 4], min: 20, age: 9 },
    'dogdoku': { solo: 1, min: 5, age: 6 },
    'dogdoku-race': { on: [2, 8], min: 8, age: 6 },
    'dominoes': { solo: 1, min: 10, age: 4 },
    'doodle-telephone': { on: [3, 16], min: 20, age: 7 },
    'draw-guess': { on: [2, 16], min: 15, age: 6 },
    'echo-cave': { on: [3, 10], min: 15, age: 7 },
    'family-game': { on: [2, 10], min: 20, age: 6 },
    'fill-the-blank': { on: [3, 12], min: 12, age: 6 },
    'franchise-frenzy': { solo: 1, min: 5, age: 6 },
    'gem-hunt': { solo: 1, on: [2, 8], min: 10, age: 6 },
    'germ-patrol': { on: [2, 4], min: 40, age: 8 },
    'hearts': { solo: 1, on: [2, 4], min: 30, age: 9 },
    'if-you-were': { on: [2, 10], min: 12, age: 6 },
    'island-builders': { solo: 1, on: [2, 4], pass: [2, 4], min: 45, age: 8 },
    'letter-dash': { on: [2, 8], pass: [2, 8], min: 10, age: 7 },
    'letter-lists': { solo: 1, on: [2, 8], min: 12, age: 7 },
    'mind-match': { on: [2, 8], min: 15, age: 6 },
    'mind-meter': { on: [2, 10], min: 15, age: 8 },
    'pinochle': { solo: 1, on: [2, 4], min: 45, age: 12 },
    'pocket-pet': { solo: 1, min: 5, age: 4 },
    'secret-agents': { on: [2, 12], min: 20, age: 8 },
    'spades': { solo: 1, on: [2, 4], min: 30, age: 9 },
    'tile-tycoon': { solo: 1, on: [2, 6], min: 45, age: 10 },
    'two-truths': { on: [2, 16], min: 15, age: 7 },
    'word-garden': { solo: 1, on: [2, 4], min: 30, age: 8 },
    'word-shake': { solo: 1, on: [2, 8], min: 10, age: 7 },
    'yaniv': { solo: 1, on: [2, 4], min: 20, age: 8 },
  };
  const WHO = [[1, 'Just me'], [2, '2'], [3, '3'], [4, '4'], [6, '5–6'], [8, '7–8'], [9, '9+']];
  const TIME = [[0, 'Any'], [10, '10 min'], [20, '20 min'], [30, '30 min'], [99, 'Longer']];
  const AGE = [[0, 'Any'], [4, '4–5'], [6, '6–7'], [8, '8–9'], [10, '10+']];
  const WHERE = [['', 'Any'], ['on', 'One each'], ['pass', 'Sharing one']];

  const CSS = `
.quick{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;max-width:640px;margin:-12px auto 28px}
.quick button{flex:1 1 220px;min-height:60px;padding:0 16px;border:0;border-radius:20px;background:rgba(255,255,255,.16);color:#fff;font:inherit;font-size:19px;font-weight:800;cursor:pointer}
.quick button:active{transform:scale(.97)}
@media (max-width:480px){.quick{gap:8px;margin-bottom:22px}.quick button{flex:1 1 0;min-width:0;min-height:56px;padding:4px 8px;font-size:16px;line-height:1.15}}
body.searching .quick{display:none}
.jcin{text-align:center;text-transform:uppercase;letter-spacing:8px;font-weight:900!important;font-size:34px!important}
.jcin::placeholder{letter-spacing:8px;color:#c3cbdb}
.wprow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}
.wprow b{flex:0 0 100%;font-size:17px}
.wpc{min-height:48px;min-width:48px;padding:0 14px;border:3px solid #d6dcea;border-radius:16px;background:#fff;color:#1b2a4a;font:inherit;font-size:17px;font-weight:800;cursor:pointer}
.wpc.on{background:#4c6ef5;border-color:#4c6ef5;color:#fff}
@media (max-width:480px){.wprow{gap:6px;margin-bottom:10px}.wpc{min-height:44px;min-width:0;padding:0 9px;font-size:15px;border-radius:13px;border-width:2px}.wpn{margin-top:10px}}
.wpn{display:flex;align-items:center;gap:12px;margin:16px 0 10px;font-size:19px;font-weight:800}
.wpn span{flex:1}
.wpn button{min-height:52px;padding:0 18px;border:0;border-radius:16px;background:#ffd43b;color:#1b2a4a;font:inherit;font-size:18px;font-weight:800;cursor:pointer}
.wplist{display:grid;gap:10px}
.wplist .titem{background:#f6f8fc;box-shadow:none;border:3px solid #e4e8f1;min-height:76px;padding:8px 12px}
.wplist .titem .e img{width:40px;height:40px;border-radius:10px;display:block}
.wplist .titem .w span{white-space:normal}
.wplist .titem.pick{border-color:#ffd43b;background:#fff7d6}
`;
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const row = document.createElement('div');
  row.className = 'quick';
  row.innerHTML = '<button type="button" data-q="join">🔑 Join with a code</button><button type="button" data-q="pick">🎯 What should we play?</button>';
  document.querySelector('.srch').after(row);

  const box = document.createElement('dialog');
  box.className = 'fb';
  box.innerHTML = '<div class="fbhead"><span style="width:56px"></span><h2></h2><button class="fbx" aria-label="Close">✖️</button></div><div class="fbbody"></div>';
  document.body.append(box);
  const title = box.querySelector('h2'), body = box.querySelector('.fbbody');
  box.querySelector('.fbx').onclick = () => box.close();
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  row.addEventListener('click', (e) => { const q = e.target.closest('[data-q]')?.dataset.q; if (q === 'join') openJoin(); else if (q === 'pick') openPick(); });

  /* ───────── 🔑 Join with a code ───────── */
  const nameOf = (folder) => { const g = GAMES.find((x) => x.folder === folder); return g ? `${g.emoji || '🎮'} ${g.name}` : folder; };
  function openJoin() {
    title.textContent = '🔑 Join with a code';
    body.innerHTML = `<form autocomplete="off"><label for="jc">Type the room code</label>
      <input id="jc" class="jcin" maxlength="6" placeholder="_____" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go">
      <p class="fbhint">The host sees it in their waiting room. You don’t need to know which game it is.</p>
      <p class="fberr" aria-live="polite" hidden></p><button class="fbsend" type="submit">▶️ Join</button></form>`;
    const input = body.querySelector('input'), err = body.querySelector('.fberr'), go = body.querySelector('.fbsend');
    const say = (t) => { err.textContent = t; err.hidden = !t; };
    input.oninput = () => { const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v !== input.value) input.value = v; say(''); };
    body.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const code = input.value;
      if (code.length === 6) { location.href = `brain-wager/?t=${code}`; return; }   // Brain Wager's take-your-time quizzes
      if (code.length !== 5) { say(code ? `That’s ${code.length}. A room code has 5 letters or numbers.` : 'Type the code first.'); input.focus(); return; }
      go.disabled = true; go.textContent = '🔍 Finding the room…'; say('');
      let r = null;
      try {
        const c = await import('./pinochle/js/config.js');
        const res = await fetch(`${c.SUPABASE_URL}/rest/v1/rpc/jg_room_find`, { method: 'POST', headers: { apikey: c.SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
        if (res.ok) r = await res.json();
      } catch (x) { /* said below */ }
      if (r?.game && GAMES.some((g) => g.folder === r.game)) {
        go.textContent = `Going to ${nameOf(r.game)}…`;
        location.href = `${r.game}/?join=${code}`;
        return;
      }
      go.disabled = false; go.textContent = '▶️ Join';
      say(r ? 'No open room has that code. Check it with the host, and that their room is still open.' : 'Couldn’t look it up. Check your internet and try again.');
    };
    if (!box.open) box.showModal();
    input.focus();
  }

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
    body.innerHTML = chips('who', '👥 How many people?', WHO) + (f.who > 1 ? chips('where', '📱 Devices', WHERE) : '')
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
