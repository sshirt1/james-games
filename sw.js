// Network first, falling back to the saved copy, so the site opens offline
// but always picks up new versions when there is a connection.
// Every game on the site shares one cache storage, so only touch caches with our own prefix.
const PREFIX = 'james-games-';
const CACHE = PREFIX + 'v288';   // also the site's version: pinochle/js/update.js compares it with the server's
// The home page and the small games. Bigger games (like dominoes/) have their own sw.js.
const FILES = ['./', './index.html', './homeplay.js', './fits.js', './ways.js', './popular.js', './manifest.json', './icon-512.png', './dominoes/thumb.jpg',
  './stats/', './stats/index.html', './stats/medals.js', './stats/usage.html', './stats/feedback.html', './inbox/', './inbox/index.html', './pinochle/js/usage.js', './pinochle/js/arrive.js', './pinochle/js/update.js', './pinochle/js/corner.js',
  './profile/', './profile/index.html', './support/', './support/index.html', './support/link.js',
  './brain-wager/', './brain-wager/index.html', './brain-wager/engine.js', './brain-wager/game.js', './brain-wager/net.js', './brain-wager/questions.js', './brain-wager/thumb.jpg',
  './casino/', './casino/index.html', './casino/engine.js', './casino/game.js', './casino/net.js', './casino/thumb.jpg',
  // (Dream House's 3D library, dominoes/vendor/three.bundle.min.js, is big: it's saved the first time someone plays)
  './dream-house/', './dream-house/index.html', './dream-house/style.css', './dream-house/data.js', './dream-house/prices.js', './dream-house/models.js', './dream-house/models-more.js', './dream-house/things2.js', './dream-house/models-more2.js', './dream-house/models-more3.js', './dream-house/world.js', './dream-house/game.js', './dream-house/thumb.jpg',
  './cryptograms/', './cryptograms/index.html', './cryptograms/style.css', './cryptograms/engine.js', './cryptograms/levels.js', './cryptograms/game.js', './cryptograms/thumb.jpg',
  './cryptograms/board.js', './cryptograms-race/', './cryptograms-race/index.html', './cryptograms-race/style.css', './cryptograms-race/rules.js', './cryptograms-race/quotes.js', './cryptograms-race/game.js', './cryptograms-race/net.js', './cryptograms-race/thumb.jpg',
  './bonus-round/', './bonus-round/index.html', './bonus-round/style.css', './bonus-round/engine.js', './bonus-round/puzzles.js', './bonus-round/board.js', './bonus-round/game.js', './bonus-round/thumb.jpg',
  './bonus-round-race/', './bonus-round-race/index.html', './bonus-round-race/style.css', './bonus-round-race/rules.js', './bonus-round-race/game.js', './bonus-round-race/net.js', './bonus-round-race/thumb.jpg',
  './calc-quest/', './calc-quest/index.html', './calc-quest/style.css', './calc-quest/engine.js', './calc-quest/levels.js', './calc-quest/pad.js', './calc-quest/game.js', './calc-quest/thumb.jpg',
  './calc-quest-race/', './calc-quest-race/index.html', './calc-quest-race/style.css', './calc-quest-race/rules.js', './calc-quest-race/game.js', './calc-quest-race/net.js', './calc-quest-race/thumb.jpg',
  './firework-night/', './firework-night/index.html', './firework-night/style.css', './firework-night/engine.js', './firework-night/sky.js', './firework-night/places.js', './firework-night/game.js', './firework-night/builder.js', './firework-night/thumb.jpg',
  './daily-five/', './daily-five/index.html', './daily-five/style.css', './daily-five/engine.js', './daily-five/day.js', './daily-five/home.js', './daily-five/words.js', './daily-five/guesses.js', './daily-five/duel.js', './daily-five/game.js', './daily-five/thumb.jpg',
  './daily-fours/', './daily-fours/index.html', './daily-fours/style.css', './daily-fours/engine.js', './daily-fours/day.js', './daily-fours/home.js', './daily-fours/puzzles.js', './daily-fours/game.js', './daily-fours/thumb.jpg',
  './pinochle/js/kidkit.js', './pinochle/js/kidkit.css', './pinochle/js/smallsave.js', './pinochle/js/place.js', './pinochle/js/leveltimes.js',   // (Dragon Speller's photo reader is saved the first time it's used)
  './plate-spotter/', './plate-spotter/index.html', './plate-spotter/style.css', './plate-spotter/map.js', './plate-spotter/engine.js', './plate-spotter/shared.js', './plate-spotter/plates.js', './plate-spotter/photos.js', './plate-spotter/game.js', './plate-spotter/thumb.jpg',
  ...'AK AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NH NJ NM NM2 NV NY OH OK OR PA PA2 RI SC SD TN TX UT VA VT WA WI WV'.split(' ').map((k) => `./plate-spotter/plates/${k}.jpg`),
  './comet-keys/', './comet-keys/index.html', './comet-keys/style.css', './comet-keys/engine.js', './comet-keys/game.js', './comet-keys/thumb.jpg',
  './dragon-speller/', './dragon-speller/index.html', './dragon-speller/style.css', './dragon-speller/engine.js', './dragon-speller/dragon.js', './dragon-speller/photo.js', './dragon-speller/packs.js', './dragon-speller/voice.js', './dragon-speller/sentences.js', './dragon-speller/game.js', './dragon-speller/thumb.jpg',
  './tick-tock-shop/', './tick-tock-shop/index.html', './tick-tock-shop/style.css', './tick-tock-shop/engine.js', './tick-tock-shop/coins.js', './tick-tock-shop/bake.js', './tick-tock-shop/shift.js', './tick-tock-shop/learn.js', './tick-tock-shop/game.js', './tick-tock-shop/scene.js', './tick-tock-shop/art.js', './tick-tock-shop/thumb.jpg', './tick-tock-shop/coins/1-heads.webp', './tick-tock-shop/coins/1-tails.webp', './tick-tock-shop/coins/5-heads.webp', './tick-tock-shop/coins/5-tails.webp', './tick-tock-shop/coins/10-heads.webp', './tick-tock-shop/coins/10-tails.webp', './tick-tock-shop/coins/25-heads.webp', './tick-tock-shop/coins/25-tails.webp',
  './jam-room/', './jam-room/index.html', './jam-room/style.css', './jam-room/engine.js', './jam-room/midi.js', './jam-room/sound.js', './pinochle/js/loud.js', './jam-room/game.js', './jam-room/thumb.jpg',
  './color-corner/', './color-corner/index.html', './color-corner/style.css', './color-corner/engine.js', './color-corner/paints.js', './color-corner/pages.js', './color-corner/board.js', './color-corner/store.js', './color-corner/lessons.js', './color-corner/guide.js', './color-corner/learn.js', './color-corner/game.js', './color-corner/thumb.jpg',
  './mystery-colors/', './mystery-colors/index.html', './mystery-colors/style.css', './mystery-colors/engine.js', './mystery-colors/pictures.js', './mystery-colors/game.js', './mystery-colors/thumb.jpg',
  './treat-tray/', './treat-tray/index.html', './treat-tray/style.css', './treat-tray/engine.js', './treat-tray/levels.js', './treat-tray/game.js', './treat-tray/thumb.jpg',
  './cube-coach/', './cube-coach/index.html', './cube-coach/engine.js', './cube-coach/cube3d.js', './cube-coach/quick.js', './cube-coach/scan.js', './cube-coach/game.js', './cube-coach/thumb.jpg',
  './charge-rush/', './charge-rush/index.html', './charge-rush/thumb.jpg',
  './pinball/', './pinball/index.html', './pinball/style.css', './pinball/engine.js', './pinball/themes.js', './pinball/game.js', './pinball/thumb.jpg',
  './letter-dash/', './letter-dash/index.html', './letter-dash/net.js', './letter-dash/thumb.jpg',
  './franchise-frenzy/', './franchise-frenzy/index.html', './franchise-frenzy/engine.js', './franchise-frenzy/levels.js', './franchise-frenzy/challenges.js', './franchise-frenzy/game.js', './franchise-frenzy/thumb.jpg',
  './tile-tycoon/', './tile-tycoon/index.html', './tile-tycoon/engine.js', './tile-tycoon/game.js', './tile-tycoon/net.js', './tile-tycoon/media.js', './tile-tycoon/thumb.jpg',
  './tricks/engine.js', './tricks/game.js', './tricks/net.js', './tricks/style.css',
  './spades/', './spades/index.html', './spades/thumb.jpg', './hearts/', './hearts/index.html', './hearts/thumb.jpg',
  './yaniv/', './yaniv/index.html', './yaniv/engine.js', './yaniv/game.js', './yaniv/net.js', './yaniv/thumb.jpg',
  './capture-the-flag/', './capture-the-flag/index.html', './capture-the-flag/engine.js', './capture-the-flag/game.js', './capture-the-flag/net.js', './capture-the-flag/thumb.jpg',
  './chinese-patience/', './chinese-patience/index.html', './chinese-patience/engine.js', './chinese-patience/game.js', './chinese-patience/net.js', './chinese-patience/thumb.jpg',
  './mind-match/', './mind-match/index.html', './mind-match/engine.js', './mind-match/game.js', './mind-match/duel.js', './mind-match/net.js', './mind-match/cards.js', './mind-match/thumb.jpg',
  './secret-agents/', './secret-agents/index.html', './secret-agents/engine.js', './secret-agents/words.js', './secret-agents/game.js', './secret-agents/duel.js', './secret-agents/net.js', './secret-agents/thumb.jpg',
  './fill-the-blank/', './fill-the-blank/index.html', './fill-the-blank/engine.js', './fill-the-blank/cues.js', './fill-the-blank/game.js', './fill-the-blank/net.js', './fill-the-blank/thumb.jpg',
  './surprise-slides/', './surprise-slides/index.html', './surprise-slides/engine.js', './surprise-slides/game.js', './surprise-slides/net.js', './surprise-slides/slides.js', './surprise-slides/decks-kids.js', './surprise-slides/decks-grown.js', './surprise-slides/talks-kids.js', './surprise-slides/talks-grown.js', './surprise-slides/thumb.jpg',
  './if-you-were/', './if-you-were/index.html', './if-you-were/engine.js', './if-you-were/game.js', './if-you-were/net.js', './if-you-were/questions.js', './if-you-were/thumb.jpg',
  './echo-cave/', './echo-cave/index.html', './echo-cave/engine.js', './echo-cave/game.js', './echo-cave/net.js', './echo-cave/words.js', './echo-cave/thumb.jpg',
  './mind-meter/', './mind-meter/index.html', './mind-meter/engine.js', './mind-meter/game.js', './mind-meter/net.js', './mind-meter/cards.js', './mind-meter/duel.js', './mind-meter/thumb.jpg',
  './family-game/', './family-game/index.html', './family-game/engine.js', './family-game/game.js', './family-game/net.js', './family-game/questions.js', './family-game/thumb.jpg',
  './letter-lists/', './letter-lists/index.html', './letter-lists/engine.js', './letter-lists/game.js', './letter-lists/duel.js', './letter-lists/net.js', './letter-lists/words.js', './letter-lists/thumb.jpg',
  './gem-hunt/', './gem-hunt/index.html', './gem-hunt/engine.js', './gem-hunt/game.js', './gem-hunt/net.js', './gem-hunt/prompts.js', './gem-hunt/prompts-new.js', './gem-hunt/prompts-more.js', './gem-hunt/thumb.jpg',
  './dogdoku/', './dogdoku/index.html', './dogdoku/big.js', './dogdoku/daily.js', './dogdoku/home.js', './dogdoku/engine.js', './dogdoku/game.js', './dogdoku/dogs.js', './dogdoku/thumb.jpg',
  './dogdoku-race/', './dogdoku-race/index.html', './dogdoku-race/rules.js', './dogdoku-race/game.js', './dogdoku-race/net.js', './dogdoku-race/thumb.jpg',
  './draw-guess/', './draw-guess/index.html', './draw-guess/engine.js', './draw-guess/game.js', './draw-guess/net.js', './draw-guess/pad.js', './draw-guess/words.js', './draw-guess/turns.js', './draw-guess/duel.js', './draw-guess/thumb.jpg',
  './doodle-telephone/', './doodle-telephone/index.html', './doodle-telephone/engine.js', './doodle-telephone/game.js', './doodle-telephone/net.js', './doodle-telephone/pad.js', './doodle-telephone/pdf.js', './doodle-telephone/albums.js', './pinochle/js/shapes.js', './doodle-telephone/words.js', './doodle-telephone/thumb.jpg',
  './pocket-pet/', './pocket-pet/index.html', './pocket-pet/game.js', './pocket-pet/pet.js', './pocket-pet/draw.js', './pocket-pet/rooms.js', './pocket-pet/thumb.jpg',
  './island-builders/', './island-builders/index.html', './island-builders/engine.js', './island-builders/game.js', './island-builders/net.js', './island-builders/thumb.jpg',
  './bingo/', './bingo/index.html', './bingo/engine.js', './bingo/game.js', './bingo/net.js',
  './bingo/sheets.js', './bingo/themes.js', './bingo/thumb.jpg',
  './germ-patrol/', './germ-patrol/index.html', './germ-patrol/engine.js', './germ-patrol/map.js', './germ-patrol/game.js', './germ-patrol/net.js', './germ-patrol/thumb.jpg',
  './word-shake/', './word-shake/index.html', './word-shake/engine.js', './word-shake/duel.js', './word-shake/game.js', './word-shake/net.js', './word-shake/thumb.jpg',
  './word-garden/', './word-garden/index.html', './word-garden/engine.js', './word-garden/game.js', './word-garden/everyday.txt', './word-garden/common.txt', './word-garden/words.txt', './word-garden/thumb.jpg',
  './two-truths/', './two-truths/index.html', './two-truths/engine.js', './two-truths/game.js', './two-truths/net.js', './two-truths/duel.js', './two-truths/thumb.jpg',
  // shared with Pinochle: online play and accounts (Tile Tycoon, Yaniv, Casino, Chinese Patience, Island Builders, Mind Match, Capture the Flag, Letter Lists, Gem Hunt, Two Truths, Draw & Guess, Doodle Telephone, the Family Game, Mind Meter, Bingo, Germ Patrol, Sudogku and Pocket Pet load these)
  './pinochle/vendor/peerjs.min.js', './pinochle/vendor/supabase.js', './pinochle/js/account.js', './pinochle/js/live.js', './pinochle/js/cloudlogin.js', './pinochle/js/config.js',
  './pinochle/js/avatar.js', './pinochle/js/media.js', './pinochle/js/hosttools.js', './pinochle/js/async.js', './pinochle/js/duel.js', './pinochle/js/turns.js', './pinochle/js/turns-rules.js', './pinochle/js/rivals.js', './pinochle/js/guest.js', './pinochle/js/bricks.js', './pinochle/js/gifts.js', './pinochle/js/pause.js',
  './pinochle/js/lobbyhelp.js', './pinochle/js/roomcode.js', './pinochle/js/rooms.js', './pinochle/js/roomlist.js', './pinochle/js/relay.js', './pinochle/js/direct.js', './pinochle/js/backup.js', './pinochle/js/errlog.js', './pinochle/js/meter.js', './pinochle/js/gamename.js', './pinochle/js/friends.js', './pinochle/js/gametime.js', './pinochle/js/groups.js', './pinochle/js/watch.js',
  './pinochle/js/reactions.js', './pinochle/js/chat.js', './pinochle/js/playersfold.js', './pinochle/js/topmenu.js', './pinochle/js/rematch.js', './pinochle/js/coach.js',
  // 🏘️ groups and 📅 game nights
  './groups/', './groups/index.html', './groups/style.css', './night/', './night/index.html', './challenge/', './challenge/index.html', './challenges/', './challenges/index.html', './notifications/', './notifications/index.html'];
// 📦 Only what changed is downloaded. sw-files.json (made by tools/release.mjs) has a fingerprint of every file above. When a
// new version installs, a file whose saved copy still has the same fingerprint is copied over from the old version's
// cache; the rest come from the server. The saved copy itself is checked, so a wrong or half-saved one is fetched again.
// If sw-files.json is missing or was made for another version (someone changed CACHE by hand), everything is downloaded.
// The Set drops a file listed twice.
async function install() {
  const cache = await caches.open(CACHE), files = [...new Set(FILES)], have = new Map();   // fingerprint → saved copy
  let marks = {};
  try {
    const r = await fetch(new Request('./sw-files.json', { cache: 'no-store' })), j = r.ok ? await r.json() : null;
    if (j && PREFIX + j.version === CACHE) marks = j.files;
  } catch (e) { /* download everything */ }
  if (Object.keys(marks).length) {
    try {
      const wanted = new Set(Object.values(marks));
      for (const name of (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE)) {
        const old = await caches.open(name);
        for (const f of files) {
          const r = await old.match(new URL(f, self.location).href);
          if (!r || !r.ok) continue;
          const h = await fingerprint(await r.clone().arrayBuffer());
          if (wanted.has(h) && !have.has(h)) have.set(h, r);
        }
      }
    } catch (e) { have.clear(); }
  }
  const missing = [];
  for (const f of files) {
    const r = marks[f] && have.get(marks[f]);
    if (r) await cache.put(f, r.clone()); else missing.push(f);
  }
  // cache: 'reload' so a new version saves fresh files, not ones the browser kept from before the update.
  await cache.addAll(missing.map((f) => new Request(f, { cache: 'reload' })));
}
async function fingerprint(buf) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}
self.addEventListener('install', (e) => { e.waitUntil(install().then(() => self.skipWaiting())); });
// pinochle/js/update.js asks which version this worker is
self.addEventListener('message', (e) => { if (e.data?.t === 'version') e.ports?.[0]?.postMessage({ version: CACHE }); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // cache: 'no-cache' asks the server whether a file changed every time (a quick 304 when it hasn't),
  // so the browser never mixes a new page with old scripts from its own short-term cache after an update.
  // Pages too: GitHub Pages lets browsers keep a page for 10 minutes, which made the Home Screen app open
  // an old home page right after an update. (A page that redirects, like /james-games to /james-games/,
  // goes through the browser's own fetch, since a followed redirect can't be handed back to a page load.)
  const got = e.request.mode === 'navigate'
    ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((r) => (r.redirected ? fetch(e.request) : r))
    : fetch(new Request(e.request, { cache: 'no-cache' }));
  // A page is saved without its ?join=… part, so any link to it can use the saved copy.
  const page = e.request.mode === 'navigate', key = page ? e.request.url.split(/[?#]/)[0] : e.request;
  const net = got.then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {})); }
    return r;
  });
  const saved = () => caches.match(key);
  // Don't wait for a connection that never answers (a phone just waking up says it's online before it is): until the page
  // arrives the Home Screen app is a black screen. After a few seconds the saved copy opens, if there is one.
  const slow = new Promise((ok) => setTimeout(ok, page ? 3000 : 8000)).then(saved).then((m) => m || net);
  e.respondWith(Promise.race([net, slow]).catch(() => saved().then((m) => m || (page ? caches.match('./index.html') : null) || Response.error())));
});

// 🔔 Notifications for take-your-time games ("It's your move!"), sent by supabase/functions/jg-push.
// payload: { title, body, url (relative to the site, e.g. 'word-garden/?g=…'), tag, badge }
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const url = new URL(d.url || './', self.registration.scope).href;
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'James Games', { body: d.body || 'It’s your move!', tag: d.tag, renotify: !!d.tag, icon: 'icon-512.png', badge: 'icon-512.png', data: { url } }),
    typeof d.badge === 'number' && self.navigator.setAppBadge ? (d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {}) : null,
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url && 'focus' in c) return c.focus();
    const any = list.find((c) => 'navigate' in c);
    // a page this worker doesn't control (Dominoes has its own) can't be moved: open a new one
    if (any) return any.navigate(url).then((c) => (c ? c.focus() : null)).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
