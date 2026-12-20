// The game's name, small and out of the way, so players can always check which game they're in.
// Games put gameNameTag('🃏 Yaniv') at the top of whatever the ☰ menu button opens (and of the online
// waiting room) when that screen doesn't already show the game's name as its title. Nothing is added to
// the top bar or the play area, so it takes no space during play.
// Plain (non-module) scripts can load this file with <script type="module" src="../pinochle/js/gamename.js">
// and call window.jgGameNameTag(label), or just write <div class="gn-tag">🃏 Yaniv</div> themselves.

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.gn-tag{display:table;margin:0 auto 10px;padding:4px 14px;border-radius:999px;background:rgba(127,127,127,.22);color:inherit;
  font:800 15px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;letter-spacing:.2px;opacity:.92;white-space:nowrap;
  max-width:100%;overflow:hidden;text-overflow:ellipsis}
.gn-tag small{font-weight:600;opacity:.75;margin-left:4px}
`;
if (typeof document !== 'undefined' && !document.getElementById('gn-css')) {
  const s = document.createElement('style');
  s.id = 'gn-css';
  s.textContent = CSS;
  (document.head || document.documentElement).append(s);
}

// label: the game's emoji and name, as on the home page, for example '🃏 Yaniv'. Plain text.
export function gameNameTag(label) {
  return `<div class="gn-tag" role="note" aria-label="You are playing ${esc(label)}">${esc(label)}</div>`;
}
if (typeof window !== 'undefined') window.jgGameNameTag = gameNameTag;
