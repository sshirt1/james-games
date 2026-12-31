// 🔥 Most played first: the home page's game order (index.html's 🎮 All games and the three ways' lists in ways.js).
// The order comes from jg_popular() (stats/supabase/popular.sql): only game folders, most played in the last 7 days first,
// worked out by a timer every 3 hours. This device asks at most every 6 hours and keeps the answer (jamesGames.popular),
// so a page open costs nothing. 🔤 A to Z is one tap away (jamesGames.order: 'az'); most played is the default for everyone,
// new or returning, since most people don't know the games yet and returning players have their own games at the top anyway.
// Games nobody played this week come after, A to Z. Listens: 'jgorder' is sent when the order or the choice changes.
(function () {
  const KEY = 'jamesGames.popular', CHOICE = 'jamesGames.order', EVERY = 6 * 3600e3;
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* */ }
  const ok = () => Array.isArray(data?.order) && data.order.length > 0;
  const rank = () => { const m = new Map(); if (ok()) data.order.forEach((f, i) => m.set(f, i)); return m; };
  window.jgOrder = {
    hot: () => { try { return localStorage.getItem(CHOICE) !== 'az'; } catch (e) { return true; } },
    set(hot) { try { localStorage.setItem(CHOICE, hot ? 'hot' : 'az'); } catch (e) { /* */ } dispatchEvent(new Event('jgorder')); },
    known: ok,   // false until the first answer comes (or when nobody played anything this week)
    sort(list) {
      const r = rank(), far = 1e6;
      return [...list].sort((a, b) => (r.get(a.folder) ?? far) - (r.get(b.folder) ?? far) || a.name.localeCompare(b.name));
    },
    // the switch, the same on the home page and in each way's list
    switchHTML() {
      const h = this.hot();
      return `<div class="ordersw" role="group" aria-label="Order of the games"><button type="button" data-order="hot" aria-pressed="${h}">🔥 Most played</button>`
        + `<button type="button" data-order="az" aria-pressed="${!h}">🔤 A to Z</button></div>`;
    },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-order]');
    if (b) window.jgOrder.set(b.dataset.order === 'hot');
  });
  if (!data || !(Date.now() - (data.t || 0) < EVERY)) {
    (async () => {
      try {
        const c = await import('./pinochle/js/config.js');
        const res = await fetch(`${c.SUPABASE_URL}/rest/v1/rpc/jg_popular`, { method: 'POST', headers: { apikey: c.SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' });
        if (!res.ok) return;
        const r = await res.json();
        if (!Array.isArray(r?.order)) return;
        const same = JSON.stringify(r.order) === JSON.stringify(data?.order);
        data = { t: Date.now(), order: r.order.filter((f) => typeof f === 'string').slice(0, 200) };
        try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* */ }
        if (!same) dispatchEvent(new Event('jgorder'));
      } catch (e) { /* offline: keep the order we had, or A to Z */ }
    })();
  }
})();
