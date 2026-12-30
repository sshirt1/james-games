// 📬 Challenges between two friends, the parts every game with challenges shares (Bonus Round, Cryptograms and Calc Quest
// through duel.js, Daily Five and Word Shake through their own duel.js), and the 👥 Friends list:
//   challengesHTML(items, …)  the "📬 Your challenges" box at the top of a game's start screen
//   new Rivals(game, redraw)  each friend's all-time record and current streak in that game (stats/supabase/rivals.sql)
//   rivalText(r, name)        "You lead Shai 5–3" and "🔥 You’ve won the last 3"; rivalHTML() for a picker row, rivalBox() for a results screen
// Records count only finished challenges between the two of you, so they're yours to see (and the friend's).
import { supabaseClient as sb } from './account.js';

export const DAY = 24 * 3600 * 1000;   // a finished challenge stays in the box this long, so its result is seen
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CSS = `.jgc h3{margin:0 0 4px}.jgc-row{display:flex;align-items:center;gap:10px;width:100%;min-height:62px;margin-top:8px;padding:6px 12px;border:0;border-radius:18px;background:rgba(127,127,127,.16);color:inherit;font:inherit;font-weight:600;text-align:left;line-height:1.2;cursor:pointer}
.jgc-row.hot{background:#ffe066;color:#2b2540}.jgc-row>span:nth-child(2){flex:1;min-width:0;overflow-wrap:anywhere}.jgc-row small{display:block;font-size:15px;opacity:.85;font-weight:500}.jgc-row b{flex:none;font-size:16px}
.jgc-av{flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:26px}
.jgr{display:block;font-size:15px;font-weight:500;opacity:.9;margin-top:2px}.jgr-box{margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(127,127,127,.14);font-size:17px;line-height:1.35}`;
function css() { if (typeof document === 'undefined' || document.getElementById('jgcCss')) return; const s = document.createElement('style'); s.id = 'jgcCss'; s.textContent = CSS; document.head.append(s); }

// The box. items: [{ id, them: { id, name }, note, go, hot }], already in order (your turn first, then waiting, then finished).
// attr: the game's click attribute ('du' gives data-du="open" data-v="<id>"); face(id): that player's avatar html.
export function challengesHTML(items, { attr, face }) {
  if (!items?.length) return ''; css();
  return `<div class="jgc"><h3>📬 Your challenges</h3>${items.map((i) => `<button class="jgc-row ${i.hot ? 'hot' : ''}" data-${attr}="open" data-v="${esc(i.id)}"><span class="jgc-av">${face(i.them.id)}</span><span>${esc(i.them.name)}<small>${i.note}</small></span><b>${i.go}</b></button>`).join('')}</div>`;
}
// Keep finished challenges for a day after they ended, and the newest few at most
export const recent = (games, n = 3) => games.filter((g) => g.status === 'done' && Date.now() - Date.parse(g.updatedAt || 0) < DAY).slice(0, n);

// r: one line of jg_rivals() (or nothing: no finished challenges yet). name: the friend's name, as typed (escaped here).
export function rivalText(r, name) {
  const n = name; if (!r || !(r.w + r.l + r.t)) return { rec: `Your first challenge with ${n}`, streak: '' };
  const ties = r.t ? `, ${r.t} tie${r.t > 1 ? 's' : ''}` : '';
  const rec = r.w > r.l ? `You lead ${n} ${r.w}–${r.l}${ties}` : r.l > r.w ? `${n} leads ${r.l}–${r.w}${ties}` : `You and ${n} are even at ${r.w}–${r.l}${ties}`;
  const k = +r.n || 1, streak = r.s === 'w' ? (k > 1 ? `🔥 You’ve won the last ${k}` : 'You won the last one')
    : r.s === 'l' ? (k > 1 ? `🔥 ${n} has won the last ${k}` : `${n} won the last one`) : k > 1 ? `The last ${k} were ties` : 'The last one was a tie';
  return { rec, streak };
}
// For a friend's row in the "who?" list (inside its name's <span>)
export function rivalHTML(r, name) { const t = rivalText(r, name); css(); return `<small class="jgr">⚔️ ${esc(t.rec)}${t.streak ? ` · ${esc(t.streak)}` : ''}</small>`; }
// For the results screen and a challenge's own screen
export function rivalBox(r, name, title = 'All-time record') { const t = rivalText(r, name); css(); return `<p class="jgr-box">⚔️ <b>${esc(title)}:</b> ${esc(t.rec)}${t.streak ? `<br>${esc(t.streak)}` : ''}</p>`; }

// For the 👥 Friends list (all games together), short, under the friend's name. Nothing before your first finished challenge.
export function rivalShort(r, name) {
  if (!r || !(r.w + r.l + r.t)) return '';
  const rec = r.w > r.l ? `You lead ${r.w}–${r.l}` : r.l > r.w ? `${name} leads ${r.l}–${r.w}` : `Even at ${r.w}–${r.l}`, k = +r.n || 1;
  const streak = k < 2 ? '' : r.s === 'w' ? ` · 🔥 you’ve won ${k} in a row` : r.s === 'l' ? ` · 🔥 ${name} has won ${k} in a row` : '';
  return `📬 Challenges: ${rec}${streak}`;
}
// The records for one game (or game '*': all of them together). get(id) is undefined until they've loaded, or if they can't be.
export class Rivals {
  constructor(game, redraw, client = () => sb) { this.game = game; this.redraw = redraw; this.client = client; this.map = null; this.busy = null; }
  get ready() { return !!this.map; }
  get(id) { return this.map ? this.map.get(id) || null : undefined; }
  load() {
    const c = this.client(); if (!c) return Promise.resolve();
    return (this.busy ||= c.rpc('jg_rivals', { p_game: this.game === '*' ? null : this.game }).then(({ data, error }) => {
      if (error) throw error; this.map = new Map((data || []).filter((r) => r.game === this.game).map((r) => [r.id, r]));
    }).catch(() => { /* not switched on yet, or offline: the records just don't show */ }).finally(() => { this.busy = null; this.redraw?.(); }));
  }
}
