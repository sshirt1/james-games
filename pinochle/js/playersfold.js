// 👥 Folds a game's strip of players (#players: names, who's done, scores) into one small button, so a phone has room for
// the game. Tap it to see everyone, tap again to fold it back. The choice is kept on this device, for each game.
//
//   foldPlayers('doodle-telephone', { always: true, extra: () => 'Round 1 of 8' });
//     always  start folded on every screen (otherwise only on phones and other small screens)
//     extra   a few words to show on the folded button (plain text), like the round
//
// It works from what the game draws: each player is a `.pl` (the player's own is `.me`, someone taken out is `.out`) with
// `.st` for what they're doing and `.sc` for their score. `.turn` marks whose turn
// it is. The folded button says whose turn it is, how many are done and your own score.
const DONE = /✅|👍|🔒/, BUSY = /✏|🤔|💭|🗳|📝|🔍|✍|🌱/u;
export const small = () => innerWidth < 700 || innerHeight < 640;

const CSS = `
.pf-tog{min-height:44px;border-radius:16px;padding:0 14px;background:rgba(0,0,0,.3);color:#fff;font:inherit;font-weight:800;font-size:16px;line-height:1.2;border:0;cursor:pointer;
  flex:0 1 auto;max-width:100%;-webkit-tap-highlight-color:transparent}
#players.pf-folded>:not(.pf-tog){display:none!important}
#players.pf-folded{padding-bottom:4px}
/* the party games' question and clock: one slim row for the clock on a phone, so the answers fit */
@media (max-width:699px){
  .pf-tog{min-height:44px;font-size:15px;padding:0 12px}
  #bar{gap:6px 10px!important;padding:0 10px 6px!important}
  #bar .qcard{flex-basis:100%;padding:6px 12px}
  #bar .qcard.wait,#bar .qcard.pickwait{font-size:18px}
  #bar .clock{min-width:0;gap:4px;flex:1 1 120px}
  #bar .clock .t{font-size:23px;gap:8px;white-space:nowrap;min-width:0}
  #bar .clock .t small{font-size:13px;overflow:hidden;text-overflow:ellipsis;min-width:0}
  #bar .clock .tbar{height:9px}
  #bar .qcard~.clock{flex:1 1 100%;max-width:none;flex-direction:row;align-items:center;gap:10px}
  #bar .qcard~.clock .tbar{flex:1;min-width:40px}
}
`;

export function foldPlayers(game, { always = false, extra = () => '' } = {}) {
  const el = document.getElementById('players'), key = `jgPlayersFold.${game}`;
  if (!el) return;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
  let pref = null;
  try { pref = localStorage.getItem(key); } catch (e) { /* */ }
  const folded = () => (pref ? pref === '1' : always || small());
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'pf-tog';
  const text = (x) => x?.textContent.trim() || '';
  // One entry per person: a `.st` (a team's `.pl` can hold several people).
  const people = () => [...el.querySelectorAll('.pl')].flatMap((pl) => {
    const st = [...pl.querySelectorAll('.st')];
    return st.length ? st.map((x) => ({ pl, st: text(x), name: text(x.previousElementSibling) })) : pl.querySelector('.av') ? [{ pl, st: '', name: '' }] : [];
  }).filter((x) => !x.pl.classList.contains('out') && x.st !== '🚫');
  function label(all) {
    const bits = [`👥 ${all.length}`];
    const turn = all.filter((x) => x.pl.classList.contains('turn')), rest = all.filter((x) => !turn.includes(x));   // whose turn it is
    const done = rest.filter((x) => DONE.test(x.st)).length, busy = rest.filter((x) => !DONE.test(x.st) && BUSY.test(x.st)).length;
    if (turn.length) bits.push(`${turn[0].st} ${turn.map((x) => x.name).join(', ')}`);
    if (busy) bits.push(`✅ ${done} of ${done + busy}`); else if (done) bits.push(`✅ ${done}`);
    const me = el.querySelector('.pl.me'), mine = text(me?.querySelector('.sc') || me?.closest('.tm')?.querySelector('.tn'));
    if (mine && mine !== '0') bits.push(`⭐ ${mine}`);
    const x = extra(); if (x) bits.push(x);
    return bits.join(' · ');
  }
  const watch = new MutationObserver(() => update());
  function update() {
    watch.disconnect();
    const rows = people();
    const f = rows.length > 0 && folded();
    if (!rows.length) b.remove(); else if (el.firstChild !== b) el.prepend(b);
    el.classList.toggle('pf-folded', f);
    document.body.classList.toggle('pf-small', f);   // the players are folded: a game can tidy other rows too
    const t = f ? `${label(rows)} ▾` : `👥 ${rows.length} ▴`;
    if (b.textContent !== t) b.textContent = t;
    b.setAttribute('aria-expanded', String(!f));
    b.setAttribute('aria-label', f ? `Show players. ${label(rows)}` : 'Hide players');
    watch.observe(el, { childList: true, subtree: true, characterData: true });
  }
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    pref = folded() ? '0' : '1';
    try { localStorage.setItem(key, pref); } catch (x) { /* */ }
    update();
  });
  addEventListener('resize', update);
  update();
}
