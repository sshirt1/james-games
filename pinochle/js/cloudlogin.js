// ☁️ Signing in for small games that keep their saves on the account (Domino Rally, Treat Tray).
// The accounts load on their own, so if they can't (offline, blocked), the game still runs and saves on the device.
let got = null;
// { account, sb, signIn, signOut }, or null when accounts aren't there
export function accounts() {
  got ||= import('./account.js').then(async (m) => {
    if (!m.supabaseClient) return null;
    await m.verify().catch(() => {});
    return { account: m.account, sb: m.supabaseClient, signIn: m.signIn, signOut: m.signOut };
  }).catch(() => { got = null; return null; });
  return got;
}
const CSS = `#cloudLogin{border:0;border-radius:28px;padding:22px;width:min(420px,calc(100vw - 28px));color:#2b2540;background:#fff;font:600 18px/1.35 Fredoka,ui-rounded,system-ui,sans-serif;text-align:center}
#cloudLogin::backdrop{background:rgba(20,14,40,.55)}#cloudLogin h2{margin:0 0 6px;font-size:26px}#cloudLogin p{margin:0 0 12px}
#cloudLogin input{display:block;width:100%;box-sizing:border-box;min-height:54px;margin:0 0 10px;padding:0 16px;border:3px solid #cfc8e6;border-radius:16px;font:inherit;font-size:20px;color:inherit;background:#fff;-webkit-user-select:auto;user-select:auto}
#cloudLogin button{display:block;width:100%;min-height:56px;margin:8px 0 0;border:0;border-radius:18px;font:inherit;font-size:19px;color:inherit;background:#eeeaf8;cursor:pointer}
#cloudLogin button.go{background:#1a7f4b;color:#fff}#cloudLogin button:disabled{opacity:.5}#cloudLogin .er{color:#b3261e;min-height:1.35em;margin:4px 0 0}`;
// Shows the name and PIN box. Gives back true once signed in, false if they close it.
export function openSignIn(why) {
  return new Promise((done) => {
    document.getElementById('cloudLogin')?.remove();
    if (!document.getElementById('cloudLoginCss')) { const s = document.createElement('style'); s.id = 'cloudLoginCss'; s.textContent = CSS; document.head.append(s); }
    const d = document.createElement('dialog'); d.id = 'cloudLogin'; d.setAttribute('aria-label', 'Sign in');
    d.innerHTML = `<h2>🔑 Sign in</h2><p></p><form><input name="nm" placeholder="Name" maxlength="20" autocomplete="username" autocapitalize="words" aria-label="Name"><input name="pn" type="password" inputmode="numeric" placeholder="PIN" autocomplete="current-password" aria-label="PIN"><p class="er" role="status"></p>
      <button class="go" type="submit">Sign in</button><button type="button" data-v="new">✨ Make a new account</button><button type="button" data-v="x">Not now</button></form>`;
    d.querySelector('p').textContent = `${why} Use your James Games name and PIN.`;
    const f = d.querySelector('form'), er = d.querySelector('.er'), btns = [...d.querySelectorAll('button')];
    let ok = false;
    const go = async (create) => {
      er.textContent = 'One moment…'; btns.forEach((b) => { b.disabled = true; });
      try {
        const a = await accounts(); if (!a) throw new Error('Couldn\'t reach the accounts. Check your internet and try again.');
        await a.signIn(f.nm.value, f.pn.value, create); ok = true; d.close();
      } catch (e) { er.textContent = e.message; btns.forEach((b) => { b.disabled = false; }); }
    };
    f.onsubmit = (e) => { e.preventDefault(); go(false); };
    d.onclick = (e) => { const v = e.target.dataset?.v; if (v === 'new') go(true); if (v === 'x') d.close(); };
    for (const k of ['keydown', 'keyup']) d.addEventListener(k, (e) => e.stopPropagation());   // typing a name isn't a game shortcut
    d.addEventListener('close', () => { d.remove(); done(ok); });
    document.body.append(d); d.showModal();
  });
}
