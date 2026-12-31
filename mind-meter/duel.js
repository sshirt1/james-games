// 📬 Mind Meter challenges: take turns with a friend, any time (pinochle/js/turns.js does the turns, lists and links).
// You get a card and a secret 🎯 spot and write a clue; your friend turns the needle when they open it, then writes one for you.
// Points: the guesser gets the meter's points (4 bullseye, 3, 2, 1, BANDS in engine.js), and the clue giver gets 1 more when
// the guess scores 3 or 4, so a good clue pays off too. game.js gives the meter drawing (meterHTML, valueAt) so it looks the same.
// A round's d: { l, r: the card's two ends, t: the spot (5 to 95), c: the clue }; a: where the needle was locked in (0 to 100).
import { TakeTurns } from '../pinochle/js/turns.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PTS = { 4: '🎯 Bullseye! 4 points', 3: '3 points', 2: '2 points', 1: '1 point', 0: 'No points this time' };

export function mindMeterChallenges({ E, meterHTML, valueAt, changed, signIn }) {
  const card = (d) => ({ card: { left: d.l, right: d.r } });
  const newCard = (not) => { const L = E.CARDS.filter(([a]) => a !== not); const [l, r] = L[Math.floor(Math.random() * L.length)]; return { l, r }; };
  const points = (d, a) => { const p = E.pointsFor(E.clamp(a), d.t); return [p >= 3 ? 1 : 0, p]; };
  return new TakeTurns({
    game: 'mind-meter', label: '🎯 Mind Meter', bg: 'linear-gradient(160deg,#127a8a,#06323a)', changed, signIn,
    intro: 'Pick a friend. You get a secret 🎯 spot and give a clue for it. They turn the needle when they can, then send one back to you. Close guesses score points!',
    first: 'Write your first clue', make: 'Write your clue',
    give: (el, ctx) => new Promise((done) => {
      let d = { ...newCard(), t: 5 + Math.floor(Math.random() * 91), c: '' };
      const draw = () => {
        el.innerHTML = `<h2>✏️ Your clue for ${esc(ctx.name)}</h2><p>Clue ${ctx.n} of ${ctx.of}. Only you can see the 🎯.</p>${meterHTML(card(d), { zone: d.t })}
          <button class="tt-b" data-m="card">🔀 Another card</button>
          <h3>What fits right at the 🎯?</h3><input class="mmc-in" data-m="clue" maxlength="${E.MAX_CLUE}" value="${esc(d.c)}" placeholder="Your clue" autocomplete="off" aria-label="Your clue">
          <p class="mmc-hint">Something between “${esc(d.l)}” and “${esc(d.r)}”, like a thing, a food or an animal.</p>
          <button class="tt-b go" data-m="send" ${d.c.trim() ? '' : 'disabled'}>📬 Send my clue</button><button class="tt-b" data-m="back">☰ Back</button>`;
        const inp = el.querySelector('[data-m=clue]'); inp.oninput = () => { d.c = inp.value; el.querySelector('[data-m=send]').disabled = !E.clean(d.c, E.MAX_CLUE); };
        inp.onkeydown = (e) => { if (e.key === 'Enter') el.querySelector('[data-m=send]').click(); };
      };
      el.onclick = (e) => {
        const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; const m = b.dataset.m;
        if (m === 'card') { d = { ...d, ...newCard(d.l) }; draw(); }
        if (m === 'back') { el.onclick = null; done(null); }
        if (m === 'send') { const c = E.clean(d.c, E.MAX_CLUE); if (!c) return; el.onclick = null; done({ l: d.l, r: d.r, t: d.t, c }); }
      };
      draw();
    }),
    guess: (el, d, ctx) => new Promise((done) => {
      let v = 50, moved = false, drag = false;
      el.innerHTML = `<h2>🤔 ${esc(ctx.name)}’s clue</h2><p class="mmc-clue">“${esc(d.c)}”</p>${meterHTML(card(d), { needles: [{ v, color: '#06323a', id: 'mmcNeedle' }] }).replace('class="meter ', 'class="meter mmc-live ')}
        <p class="mmc-hint" id="mmcSay">👆 Drag the needle to where you think the 🎯 is.</p>
        <button class="tt-b go" data-m="lock" disabled>🔒 Lock it in</button><button class="tt-b" data-m="back">☰ Back</button>`;
      const svg = el.querySelector('.meter svg'), lock = el.querySelector('[data-m=lock]');
      const set = (e) => { v = valueAt(svg, e); moved = true; el.querySelector('#mmcNeedle')?.setAttribute('transform', `rotate(${((v - 50) * 1.8).toFixed(2)} 100 100)`); lock.disabled = false; };
      svg.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = true; try { svg.setPointerCapture(e.pointerId); } catch (x) { /* */ } set(e); });
      svg.addEventListener('pointermove', (e) => { if (drag) set(e); });
      const end = () => { drag = false; }; svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
      el.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; if (b.dataset.m === 'back') { el.onclick = null; done(null); } if (b.dataset.m === 'lock' && moved) { el.onclick = null; done(E.clamp(v)); } };
    }),
    points,
    reveal: (d, a, ctx) => { const p = points(d, a); return `<h2>${ctx.mine ? `${esc(ctx.name)} guessed your clue` : 'Here’s the 🎯!'}</h2><p class="mmc-clue">“${esc(d.c)}”</p>${meterHTML(card(d), { zone: d.t, needles: [{ v: a, color: '#06323a', w: 4 }] })}
      <p style="font-size:22px"><b>${ctx.mine ? `${esc(ctx.name)}: ${PTS[p[1]]}` : PTS[p[1]]}</b>${p[0] ? `<br>💡 +1 for ${ctx.mine ? 'you' : esc(ctx.name)}: a great clue!` : ''}</p>`; },
    line: (d) => `“${esc(d.c)}” on ${esc(d.l)} ↔ ${esc(d.r)}`,
  });
}
// The extra look (the overlay is light, the game is dark)
export const MMC_CSS = `.tt-ov .end{font-size:18px}.mmc-clue{font-size:28px;font-weight:800;margin:4px 0 10px;overflow-wrap:anywhere}.mmc-hint{color:#5b5470;font-size:16px}
.mmc-in{display:block;width:100%;min-height:60px;padding:0 14px;border:3px solid #cfc8e6;border-radius:16px;font:inherit;font-size:22px;font-weight:800;color:#2b2540;background:#fff}.mmc-in:focus{outline:none;border-color:#1a7f4b}
.mmc-live svg{cursor:pointer;touch-action:none}`;
