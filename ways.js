// 🚪 The home page's three ways to play, which together are what makes James Games different:
//   🙂 Play solo (#solo)            against the computer or on your own, any time    FITS solo
//   📬 Challenge a friend (#challenge) take turns whenever you each have a minute    FITS ch (1: head to head, 'team': together),
//                                      and FITS group: a group challenge for many people (one link, or a whole 🏘️ group)
//   🎉 Play live together (#live)    everyone joins one room with a room code        FITS on (not async: Word Garden's is take-your-time)
// The doors are in index.html (#ways). Each opens its own list of games here, on the home page itself (#mode), so the
// usual tiles, the 🔑 room code box and the Back button all keep working. A game shows up by itself from its line in fits.js.
// Tapping a game in a list opens it that way: it notes the way in jamesGames.way (usage.js), which most games read to open
// right there (Play the computer, Start a room, or the 📬 challenge box); a live race has its own page (<game>-race/); and a
// signed-in player's challenge goes to the ⚔️ Challenges page first to pick who (challenges/?game=<folder>).
// 🧸 Little kids (games for ages 7 and under, from FITS age) is one switch for all three lists, kept on this device.
(function () {
  const FITS = window.JG_FITS || {};
  const KIDS = 'jamesGames.kidsOnly', KID_AGE = 7;
  const ARROW = '<svg viewBox="0 0 13 20" aria-hidden="true"><path d="M10.5 2.5 3 10l7.5 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const race = (f) => GAMES.some((g) => g.folder === `${f}-race`);
  const signedIn = () => { try { const u = JSON.parse(localStorage.getItem('pinochle.account') || 'null'); return !!u?.id && !u.guest; } catch (e) { return false; } };
  const kidsOnly = () => { try { return localStorage.getItem(KIDS) === '1'; } catch (e) { return false; } };

  const WAYS = {
    solo: { emoji: '🙂', tab: 'Solo', title: 'Play solo', sub: 'Against the computer or on your own. No waiting for anyone.', color: '#2f9e44',
      has: (x) => !!x.solo, way: 'solo' },
    challenge: { emoji: '📬', tab: 'Challenge', title: 'Challenge a friend', sub: 'You take your turn, then it’s theirs. Play whenever you each have a minute.', color: '#e8590c',
      has: (x) => !!x.ch || !!x.group, way: 'duel' },
    live: { emoji: '🎉', tab: 'Live', title: 'Play live together', sub: 'Start a room and share its code. Everyone plays at the same time, on their own phone or tablet.', color: '#5f3dc4',
      has: (x) => !!x.on && !x.async, way: 'online' },
  };
  const gamesFor = (k, kids = kidsOnly()) => GAMES.filter((g) => !g.hidden && FITS[g.folder] && WAYS[k].has(FITS[g.folder]) && (!kids || FITS[g.folder].age <= KID_AGE)).sort(byName);

  // the doors: how many games each way has
  function counts() {
    for (const k of Object.keys(WAYS)) { const el = document.querySelector(`[data-count="${k}"]`); if (el) el.textContent = `${gamesFor(k, false).length} games`; }
  }

  // ---------------------------------------------------------------- one way's list
  const mode = document.createElement('section');
  mode.id = 'mode'; mode.hidden = true; mode.setAttribute('aria-live', 'polite');
  document.body.append(mode);
  let shown = '', scrollBack = 0, fromHome = false;

  function href(k, f) {
    if (k === 'live' && race(f)) return `${f}-race/`;
    if (k === 'challenge' && signedIn() && FITS[f]?.ch) return `challenges/?game=${encodeURIComponent(f)}`;   // a group challenge: its own 📬 box
    return `${f}/`;
  }
  function pill(k, g) {
    const x = FITS[g.folder];
    if (k === 'live') {
      // 👥 the group size it's most fun with (best), not everything it allows (on), and 📺 if it also works on one shared device
      const [a, b] = x.best || x.on, n = a === b ? `${a}` : `${a}–${b}`;
      return `<span class="len" title="Best with ${n} players. ${x.on[0]} to ${x.on[1]} can play." aria-label="Best with ${n} players, ${x.on[0]} to ${x.on[1]} can play">👥 Best ${n}</span>`
        + (x.pass ? '<span class="len dev" title="Also works on one shared device" aria-label="Also works on one shared device">📺<b> One device</b></span>' : '');
    }
    if (k === 'challenge' && x.ch === 'team') return '<span class="len">🤝 Together</span>';
    if (k === 'challenge' && !x.ch && x.group) return '<span class="len">👥 Group</span>';
    return '';
  }
  function tileFor(k, g) {
    return `<div class="tile"><a class="game" data-way="${k}" data-f="${esc(g.folder)}" href="${esc(href(k, g.folder))}"><div class="pic"><img src="${esc(g.folder)}/thumb.jpg" alt="" loading="lazy">${pill(k, g)}</div>
      <div class="info"><div class="top"><span class="emoji">${g.icon ? `<img src="${esc(g.icon)}" alt="">` : g.emoji}</span><h2>${esc(g.name)}</h2></div><p>${g.blurb}</p></div></a></div>`;
  }
  const block = (title, sub, games, k) => games.length ? `<section class="msec"><h2>${title}</h2>${sub ? `<p class="secsub">${sub}</p>` : ''}<div class="grid">${games.map((g) => tileFor(k, g)).join('')}</div></section>` : '';
  function groups(k) {
    const list = gamesFor(k);
    if (!list.length) return '<p class="none">No games here are for little kids yet. Tap 🧸 Little kids to see them all.</p>';
    // 🔥 most played first (popular.js), or 🔤 A to Z by kind
    const hot = !!window.jgOrder?.hot(), order = (l) => (hot ? window.jgOrder.sort(l) : l);
    if (k === 'challenge') {
      return block('⚔️ Head to head', 'You both get the same puzzle or take turns. The better score wins.', order(list.filter((g) => FITS[g.folder].ch && FITS[g.folder].ch !== 'team')), k)
        + block('🤝 Team up', 'Play together, not against each other. Beat your best as a team.', order(list.filter((g) => FITS[g.folder].ch === 'team')), k)
        + block('👥 Group challenges', 'For lots of people at once, like a class, a team at work or the family. Share one link anyone can join, or invite a whole group.', order(list.filter((g) => FITS[g.folder].group)), k);
    }
    if (hot) return block('🔥 Most played', window.jgOrder.known() ? 'What people played most in the last 7 days.' : '', order(list), k);
    return SECTIONS.map((sec) => block(sec.title, '', list.filter((g) => (g.section || 'kids') === sec.id), k)).join('');
  }
  function tools(k) {
    const kids = kidsOnly();
    const sw = `<button type="button" class="kidsw" data-kids aria-pressed="${kids}"><i aria-hidden="true">${kids ? '✓' : ''}</i>🧸 Little kids</button>${window.jgOrder ? window.jgOrder.switchHTML() : ''}`;
    if (k === 'live') {
      return `<form class="joinbox" data-joinbox autocomplete="off"><label for="jcMode">🔑 Got a room code?</label><div class="jbrow"><input id="jcMode" class="jbin" maxlength="5" placeholder="_____" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-label="Room code"><button class="jbgo" type="submit">▶️ Join</button><button class="jbwatch" type="submit" value="watch" aria-label="Just watch">👀</button></div><p class="jberr" aria-live="polite" hidden></p></form>
        <p class="mnote">👥 Best: the group size each game is most fun with. 📺 One device: everyone can also play together on one screen. A TV, computer or tablet works best, not a phone.</p>
        <div class="mtools">${sw}<button type="button" data-q="pick">🎯 What should we play?</button><a href="vote/">🗳️ Vote together</a>${signedIn() ? '<a href="night/?new=1">📅 Plan a game night</a>' : ''}</div>`;
    }
    if (k === 'challenge') return `<div class="mtools">${sw}${signedIn() ? '<a href="challenges/">⚔️ My challenges</a>' : ''}</div>`;
    return `<div class="mtools">${sw}</div>`;
  }
  function draw(k) {
    const w = WAYS[k];
    mode.innerHTML = `<div class="mbar"><button type="button" class="mback" data-mback aria-label="Back to all games">${ARROW}All games</button>
      <nav class="mtabs" aria-label="Ways to play">${Object.entries(WAYS).map(([id, x]) => `<a href="#${id}" ${id === k ? 'aria-current="page"' : ''}><span aria-hidden="true">${x.emoji}</span>${x.tab}</a>`).join('')}</nav></div>
      <div class="mtitle"><span class="de" aria-hidden="true">${w.emoji}</span><div><h1>${w.title}</h1><p>${w.sub}</p></div></div>
      ${tools(k)}${groups(k)}`;
    window.jgJoinBox?.(mode.querySelector('[data-joinbox]'));
  }
  function route() {
    const k = location.hash.slice(1);
    if (WAYS[k]) {
      if (!shown) scrollBack = scrollY;
      const was = shown; shown = k;
      draw(k);
      mode.hidden = false; document.body.classList.add('moding');
      document.title = `${WAYS[k].title} · James Games`;
      if (was !== k) scrollTo(0, 0);
    } else if (shown) {
      shown = ''; fromHome = false; mode.hidden = true; mode.innerHTML = '';
      document.body.classList.remove('moding');
      document.title = TITLE;
      scrollTo(0, scrollBack);
    }
  }
  const TITLE = document.title;
  addEventListener('hashchange', route);
  // A door tapped on this page adds one step to the history, so ‹ All games (or a swipe back) goes back to where you were.
  // The tabs swap one list for another without adding steps.
  document.addEventListener('click', (e) => {
    if (e.target.closest('.door')) fromHome = true;
    const tab = e.target.closest('.mtabs a');
    if (tab) { e.preventDefault(); history.replaceState(null, '', tab.getAttribute('href')); route(); return; }
    if (e.target.closest('[data-mback]')) {
      if (fromHome) { fromHome = false; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); route(); }
      return;
    }
    const b = e.target.closest('[data-kids]');
    if (b) {
      try { localStorage.setItem(KIDS, kidsOnly() ? '0' : '1'); } catch (x) { /* */ }
      draw(shown);
      return;
    }
    // a game from a list: open it that way
    const a = e.target.closest('a[data-way]');
    if (a) {
      const k = a.dataset.way, f = a.dataset.f;
      try { const m = JSON.parse(localStorage.getItem('jamesGames.way') || '{}') || {}; m[f] = WAYS[k].way; localStorage.setItem('jamesGames.way', JSON.stringify(m)); } catch (x) { /* */ }
      try { if (k === 'challenge') sessionStorage.setItem('jg.goWay', `duel:${f}`); else sessionStorage.removeItem('jg.goWay'); } catch (x) { /* */ }
    }
  });
  addEventListener('jgorder', () => { if (shown) { const y = scrollY; draw(shown); scrollTo(0, y); } });
  counts();
  route();
  window.jgWays = { WAYS, gamesFor };   // for tests
})();
