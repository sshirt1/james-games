// 👤 Guests (stats/supabase/guests.sql): someone who took a 🔗 challenge link without an account plays as a guest,
// on this browser only. This is the gentle "💾 keep your games" part:
//   guestNote()   a small box for a guest's screens (empty for everyone else); its button opens openKeep()
//   openKeep()    the name and PIN box that turns the guest into a full account (account.js keepGuest()): the same
//                 account, so their games, records and stats stay. Then the page reloads, signed in for real.
import { account, keepGuest } from './account.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CSS = `.jgg-box{margin:12px 0;padding:12px 14px;border-radius:16px;background:#fff3bf;color:#2b2540;font-size:17px;line-height:1.35;text-align:left}
.jgg-box button{display:block;width:100%;min-height:54px;margin-top:8px;border:0;border-radius:16px;background:#1a7f4b;color:#fff;font:inherit;font-weight:700;cursor:pointer}
#jgKeep{border:0;border-radius:28px;padding:22px;width:min(420px,calc(100vw - 28px));color:#2b2540;background:#fff;font:600 18px/1.35 Fredoka,ui-rounded,system-ui,sans-serif;text-align:center}
#jgKeep::backdrop{background:rgba(20,14,40,.55)}#jgKeep h2{margin:0 0 6px;font-size:26px}#jgKeep p{margin:0 0 12px}
#jgKeep input{display:block;width:100%;box-sizing:border-box;min-height:54px;margin:0 0 10px;padding:0 16px;border:3px solid #cfc8e6;border-radius:16px;font:inherit;font-size:20px;color:inherit;background:#fff;-webkit-user-select:auto;user-select:auto}
#jgKeep button{display:block;width:100%;min-height:56px;margin:8px 0 0;border:0;border-radius:18px;font:inherit;font-size:19px;color:inherit;background:#eeeaf8;cursor:pointer}
#jgKeep button.go{background:#1a7f4b;color:#fff}#jgKeep button:disabled{opacity:.5}#jgKeep .er{color:#b3261e;min-height:1.35em;margin:4px 0 0}`;
function css() { if (document.getElementById('jgGuestCss')) return; const s = document.createElement('style'); s.id = 'jgGuestCss'; s.textContent = CSS; document.head.append(s); }

export const isGuest = () => !!account.user?.guest;

export function guestNote() {
  if (!isGuest()) return ''; css();
  return '<div class="jgg-box">💾 <b>You’re playing as a guest</b>, so your games are only on this device. Make a free account to keep them, and play from anywhere.<button type="button" data-jgg="keep">💾 Keep my games</button></div>';
}

export function openKeep() {
  return new Promise((done) => {
    css(); document.getElementById('jgKeep')?.remove();
    const d = document.createElement('dialog'); d.id = 'jgKeep'; d.setAttribute('aria-label', 'Make your account');
    d.innerHTML = `<h2>💾 Keep my games</h2><p>Pick the name and PIN you’ll sign in with. Your games and records come with you.</p><form>
      <input name="nm" placeholder="Name" maxlength="20" autocomplete="username" autocapitalize="words" aria-label="Name" value="${esc(account.user?.name || '')}">
      <input name="pn" type="password" inputmode="numeric" placeholder="PIN (4 or more)" autocomplete="new-password" aria-label="PIN">
      <input name="p2" type="password" inputmode="numeric" placeholder="PIN again" autocomplete="new-password" aria-label="PIN again"><p class="er" role="status"></p>
      <button class="go" type="submit">💾 Make my account</button><button type="button" data-v="x">Not now</button></form>`;
    const f = d.querySelector('form'), er = d.querySelector('.er'), btns = [...d.querySelectorAll('button')];
    let ok = false;
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (f.pn.value !== f.p2.value) { er.textContent = 'The two PINs aren’t the same.'; return; }
      er.textContent = 'One moment…'; btns.forEach((b) => { b.disabled = true; });
      try { await keepGuest(f.nm.value, f.pn.value); ok = true; d.close(); } catch (x) { er.textContent = x.message; btns.forEach((b) => { b.disabled = false; }); }
    };
    d.onclick = (e) => { if (e.target.dataset?.v === 'x') d.close(); };
    for (const k of ['keydown', 'keyup']) d.addEventListener(k, (e) => e.stopPropagation());   // typing isn't a game shortcut
    d.addEventListener('close', () => { d.remove(); done(ok); if (ok) location.reload(); });
    document.body.append(d); d.showModal();
  });
}

document.addEventListener('click', (e) => { if (e.target.closest?.('[data-jgg="keep"]')) openKeep(); });
