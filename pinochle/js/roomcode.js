// ✏️ Pick my own room code: the host can choose the 5 letters or numbers instead of getting a random code.
//
// A game shows pickCodeButton() under its "Start a room" button. Tapping it opens a small box; "Start a room" in the
// box keeps the code here and presses the game's own start button. The game's randomCode() (net.js) then asks
// pickedCode() first. If the code turns out to be taken, the game asks for another one, and pickedCode() throws a
// message saying so (the game shows it like any other problem) instead of quietly making a random room.
// The code is kept in memory only, so a reload is back to random codes; the last one used is offered again next time.
const LAST = 'jamesGames.roomCode';
const START = '[data-a="host"], [data-o="host"], #hostBtn';
let pick = '', tried = false, ov = null, open = () => {};

const clean = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const label = () => (pick ? `✏️ Room code: ${pick}` : '✏️ Pick my own room code');

export function pickedCode() {
  if (!pick) return '';
  if (tried) {
    tried = false;
    const why = `Someone is using the room code ${pick} right now. Pick a different one.`;
    setTimeout(() => open(`${why} (If it was your room, wait a minute and try again.)`), 50);   // the game's own message can be off the screen
    throw new Error(why);
  }
  tried = true;
  return pick;
}
export const isPicked = (code) => !!pick && code === pick;
// The waiting room is showing this code (inviteButton in lobbyhelp.js): the picked code has been used.
export function codeUsed(code) { if (pick && code === pick) { pick = ''; tried = false; refresh(); } }

export function pickCodeButton() {
  setup();
  return `<div class="rc-row"><button type="button" class="rc-btn" data-rc-open>${label()}</button></div>`;
}
function refresh() { for (const b of document.querySelectorAll('[data-rc-open]')) b.textContent = label(); }

const CSS = `
/* The join box on the start screen. On a phone it gets a row to itself, above Join and Watch: beside them, neither the
   "Room code" hint nor a typed code fits. */
[data-f="code"]::placeholder,#codeIn::placeholder,#oCode::placeholder,#codeInput::placeholder{font-size:17px!important;letter-spacing:1px!important}
@media (max-width:560px){
  :is(.prow,.row,.join-row):has(>[data-f="code"],>#oCode,>#codeInput){flex-wrap:wrap!important}
  :is(.prow,.row,.join-row)>:is([data-f="code"],#oCode,#codeInput){flex:1 0 100%!important;width:100%!important;max-width:none!important;box-sizing:border-box}
  :is(.prow,.row,.join-row)>:is([data-f="code"],#oCode,#codeInput)~button{flex:1 1 0!important}
}
.rc-row{display:flex;justify-content:center;margin:8px 0 0}
.rc-btn{font:800 16px/1.2 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;min-height:44px;padding:8px 18px;border-radius:14px;cursor:pointer;
  color:inherit;background:rgba(127,127,127,.22);border:2px solid rgba(127,127,127,.5);-webkit-tap-highlight-color:transparent}
.rc-ov{position:fixed;inset:0;z-index:92;background:rgba(5,10,25,.6);display:flex;justify-content:center;align-items:flex-start;padding:max(24px,9vh) 16px 16px;overflow-y:auto;
  font:18px/1.35 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif}
.rc-ov[hidden]{display:none!important}
.rc-box{width:min(380px,100%);box-sizing:border-box;background:#fff;color:#14203a;border-radius:22px;padding:18px;text-align:center;box-shadow:0 14px 44px rgba(0,0,0,.5)}
.rc-box h2{margin:0 0 6px;font-size:22px;color:#14203a}
.rc-box p{margin:6px 0;font-size:16px;color:#43506b}
.rc-box p.rc-no{color:#c92a2a;font-weight:800;min-height:22px}
.rc-box input{width:100%;box-sizing:border-box;height:64px;margin:6px 0 0;border:3px solid #b9c4da;border-radius:16px;background:#fff;color:#14203a;text-align:center;
  font:900 32px/1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;letter-spacing:8px;text-transform:uppercase;-webkit-user-select:text;user-select:text;touch-action:auto}
.rc-box input::placeholder{color:#c3cbdb}
.rc-box input:focus{outline:none;border-color:#1c7ed6}
.rc-box button{display:block;width:100%;min-height:56px;margin:8px 0 0;border:0;border-radius:16px;font:900 19px/1.2 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;cursor:pointer;color:#fff;background:#1f9d5f}
.rc-box button.rc-alt{min-height:48px;font-size:17px;color:#14203a;background:#e4e9f3}
`;

function setup() {
  if (ov || typeof document === 'undefined' || !document.body) return;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
  ov = document.createElement('div'); ov.className = 'rc-ov'; ov.hidden = true;
  ov.innerHTML = `<form class="rc-box" role="dialog" aria-modal="true" aria-label="Pick a room code" autocomplete="off">
    <h2>✏️ Pick a room code</h2>
    <p>5 letters or numbers, like PIZZA or 2DOGS.</p>
    <input maxlength="5" placeholder="_____" aria-label="Room code" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go">
    <p class="rc-no" aria-live="polite"></p>
    <button type="submit">🏠 Start a room</button>
    <button type="button" class="rc-alt" data-rc="random">🎲 Use a random code</button>
    <button type="button" class="rc-alt" data-rc="close">✖️ Cancel</button>
    <p>Anyone who types this code can join, so pick one that’s hard to guess.</p></form>`;
  document.body.append(ov);
  const input = ov.querySelector('input'), no = ov.querySelector('.rc-no');
  const close = () => { input.blur(); ov.hidden = true; };
  // Taps and typing in the box must not reach the game behind it.
  for (const ev of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup', 'keypress', 'input', 'change', 'paste', 'submit', 'focusin', 'focusout']) {
    ov.addEventListener(ev, (e) => { if (ev === 'keydown' && e.key === 'Escape') close(); e.stopPropagation(); }, { passive: true });
  }
  input.addEventListener('input', () => { const v = clean(input.value); if (v !== input.value) input.value = v; no.textContent = ''; });
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rc]');
    if (b?.dataset.rc === 'random') { pick = ''; tried = false; refresh(); close(); start(); }
    else if (b || e.target === ov) close();
  });
  ov.firstElementChild.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = clean(input.value);
    if (v.length !== 5) { no.textContent = v ? `That’s ${v.length}. It needs 5.` : 'Type 5 letters or numbers.'; input.focus(); return; }
    pick = v; tried = false;
    try { localStorage.setItem(LAST, v); } catch (x) { /* */ }
    refresh(); close(); start();
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.(START)) tried = false;      // a fresh try, even if the last one had no internet
    if (!e.target.closest?.('[data-rc-open]')) return;
    e.preventDefault(); e.stopPropagation();
    open();
  }, true);
  open = (msg = '') => {
    let last = ''; try { last = clean(localStorage.getItem(LAST)); } catch (x) { /* */ }
    input.value = pick || last; no.textContent = msg;
    ov.hidden = false; input.focus({ preventScroll: true }); input.select();
  };
}
// Press the game's own start button (it checks the name and shows any problem itself).
function start() {
  const b = document.querySelector(START);
  if (b && !b.disabled) b.click();
}
if (typeof document !== 'undefined') { if (document.body) setup(); else document.addEventListener('DOMContentLoaded', setup); }
