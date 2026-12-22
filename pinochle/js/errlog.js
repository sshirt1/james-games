// ⚠️ Notices problems by itself and sends them to the site owner's 📬 Inbox (table jg_errors, stats/supabase/errors.sql):
// a crash in a page's code, or a room that wouldn't open. Every page loads this first, as a plain script, so it also
// catches a page that fails to start.
//
// What is sent: the message, where in the code it was, the game, the kind of device, and the last few steps on this page
// (like "hosting ABCDE", "lost the link"). No names, no chat, nothing typed in the games.
// Nothing is sent when testing on localhost or from a test tool's browser (add ?errTest to the address to send anyway).
//   jgErr.crumb('hosting ABCDE')          remember a step
//   jgErr.report('room', message, info)   send a problem the code noticed itself
(function () {
  if (window.jgErr) return;
  var me = document.currentScript && document.currentScript.src;
  var root = me ? new URL('../../', me) : new URL('./', location.href);
  var testing = /[?&]errTest/.test(location.search);
  var off = !testing && (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true || location.protocol === 'file:');
  var steps = [], sent = {}, count = 0, start = Date.now(), leaving = false;
  var game = (location.pathname.indexOf(root.pathname) === 0 ? location.pathname.slice(root.pathname.length) : '').split('/')[0];
  if (!/^[a-z0-9-]{1,32}$/.test(game)) game = 'home';

  function secs() { return Math.round((Date.now() - start) / 1000) + 's'; }
  function crumb(t) { steps.push(secs() + ' ' + String(t).slice(0, 80)); if (steps.length > 15) steps.shift(); }
  function device() {
    var d = null;
    try { d = localStorage.getItem('jamesGames.device'); } catch (e) { /* */ }
    return /^[a-z0-9]{8,32}$/.test(d || '') ? d : 'unknowndevice';
  }
  // Short places: "yaniv/game.js:120:5" instead of the whole address, and no ?join=… parts.
  function tidy(t) { return String(t || '').split(root.href).join('').replace(/\?[^\s:)]*/g, ''); }
  function report(kind, message, more) {
    try {
      message = tidy(message).slice(0, 400) || 'Unknown problem';
      if (off || leaving || !navigator.onLine || sent[kind + message] || count >= 5) return;   // each one once per page, 5 at most
      sent[kind + message] = 1; count++;
      var info = { at: '', steps: steps.slice(), page: location.pathname + (location.search ? ' ' + location.search.replace(/=[^&]*/g, '') : ''), open: secs(),
        ua: navigator.userAgent.slice(0, 250), screen: innerWidth + '×' + innerHeight, app: !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches) };
      for (var k in more || {}) info[k] = tidy(more[k]).slice(0, 1500);
      import(new URL('pinochle/js/config.js', root).href).then(function (c) {
        if (!c.SUPABASE_URL) return;
        return fetch(c.SUPABASE_URL + '/rest/v1/rpc/jg_error_send', { method: 'POST', keepalive: true,
          headers: { apikey: c.SUPABASE_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_kind: kind, p_game: game, p_message: message, p_device: device(), p_detail: info }) });
      }).catch(function () { /* never bother the player */ });
    } catch (e) { /* */ }
  }
  // Things that aren't the site's fault: browser extensions, a dropped connection, a video that couldn't start by itself.
  var NOT_OURS = /^Script error|ResizeObserver loop|AbortError|NotAllowedError|The play\(\) request|user denied|Load failed|Failed to fetch|NetworkError|network error|Importing a module script failed|dynamically imported module|The operation was aborted|webkit-masked-url|extension:\/\//i;
  addEventListener('error', function (e) {
    if (!e.message || (e.filename && e.filename.indexOf(location.origin) !== 0)) return;   // a picture that didn't load, or not our code
    var stack = (e.error && e.error.stack) || '';
    if (NOT_OURS.test(e.message) || /extension:\/\/|webkit-masked-url/.test(stack)) return;
    report('crash', e.message, { at: e.filename + ':' + e.lineno + ':' + e.colno, stack: stack });
  });
  addEventListener('unhandledrejection', function (e) {
    var r = e.reason, m = (r && r.message) || String(r), stack = (r && r.stack) || '';
    if (NOT_OURS.test(m) || NOT_OURS.test((r && r.name) || '') || /extension:\/\/|webkit-masked-url/.test(stack)) return;
    var at = (stack.match(/https?:[^\s)]+:\d+:\d+/) || [''])[0];
    report('crash', m, { at: at, stack: stack });
  });
  addEventListener('pagehide', function () { leaving = true; });
  addEventListener('pageshow', function () { leaving = false; });
  addEventListener('offline', function () { crumb('offline'); });
  addEventListener('online', function () { crumb('back online'); });
  document.addEventListener('visibilitychange', function () { crumb(document.visibilityState === 'hidden' ? 'page in the background' : 'page back'); });
  window.jgErr = { crumb: crumb, report: report };
})();
