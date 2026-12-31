// 📬 Challenges between two friends, the parts every game with challenges shares (Bonus Round, Cryptograms, Calc Quest, Treat Tray
// and Comet Keys through duel.js, Mind Meter and Two Truths through turns.js, Daily Five and Word Shake through their own duel.js), and the 👥 Friends list:
//   challengesHTML(items, …)  the challenges list inside a game's "📬 Challenges" box on its start screen (one box: rows, then New challenge)
//   CHALLENGE_GAMES           the games that have challenges, for the 👤 profile's "⚔️ Challenges together" box and the ⚔️ Challenges page (challenges/);
//                             <folder>/?challenge=<friend's id> opens a new one. A new game with challenges: add a line here, and CHALLENGE_ABOUT
//                             A 4th item true marks a team game (Draw & Guess's take turns, Mind Match, Mind Meter): both score together, so it has no win–loss record
//   new Rivals(game, redraw)  each friend's all-time record and current streak in that game (stats/supabase/rivals.sql)
//   rivalText(r, name)        "You lead Shai 5–3" and "🔥 You’ve won the last 3"; rivalHTML() for a picker row, rivalBox() for a results screen
// Records count only finished challenges between the two of you, so they're yours to see (and the friend's).
import { supabaseClient as sb } from './account.js';

export const DAY = 24 * 3600 * 1000;   // a finished challenge stays in the box this long, so its result is seen
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Class names start with jgch- (corner.js already uses .jgc)
const CSS = `.jgch-row{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;margin-top:8px;padding:8px 10px;border-radius:18px;background:rgba(127,127,127,.16);font-weight:600;text-align:left;line-height:1.25;box-sizing:border-box}
.jgch-open{flex:1;min-width:0;display:flex;align-items:center;gap:10px;min-height:48px;margin:0;padding:0;border:0;background:none!important;box-shadow:none;color:inherit;font:inherit;font-weight:600;text-align:left;line-height:1.25;cursor:pointer}
.jgch-them{color:inherit;text-decoration:none}.jgch-them>span{text-decoration:underline dotted;text-underline-offset:4px}
.jgch-row.hot{background:#ffe066;color:#2b2540}.jgch-t{flex:1;min-width:0;overflow-wrap:break-word}.jgch-t>b{display:block;font-size:19px}.jgch-t small{display:block;font-size:15px;font-weight:500;opacity:.88;margin-top:2px}
.jgch-go{flex:none;max-width:34%;padding:6px 10px;border-radius:12px;background:rgba(255,255,255,.55);color:#2b2540;font-size:15px;font-weight:700;text-align:center;line-height:1.15}.jgch-row.hot .jgch-go{background:#1a7f4b;color:#fff}
.jgch-av{flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#fff;font-size:26px}.jgch-av svg,.jgch-av img{width:100%;height:100%}
.jgch-left{display:block;font-size:15px;font-weight:600;opacity:.9;margin-top:2px}
.jgch-lim{margin:14px 0 6px}.jgch-lim h3{margin:0 0 6px}.jgch-seg{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.jgch-seg button{min-height:54px;min-width:84px;padding:0 14px;border:0;border-radius:16px;background:rgba(127,127,127,.18);color:inherit;font:inherit;font-weight:700;cursor:pointer}.jgch-seg button[aria-pressed=true]{background:#1a7f4b;color:#fff}
.jgch-link{display:flex;align-items:center;gap:10px;width:100%;min-height:64px;margin-top:8px;padding:8px 12px;border:0;border-radius:18px;background:rgba(127,127,127,.16);color:inherit;font:inherit;font-weight:600;text-align:left;line-height:1.25;box-sizing:border-box;cursor:pointer}.jgch-link.on{background:#ffe066;color:#2b2540}.jgch-link>span:nth-child(2){flex:1;min-width:0}.jgch-link small{display:block;font-size:15px;font-weight:500;opacity:.88}
.jgch-link .jgch-av{background:#fff}.jgch-x{flex:none;min-width:48px;min-height:48px;border:0;border-radius:12px;background:rgba(255,255,255,.55);color:#2b2540;font:inherit;font-weight:700;cursor:pointer}
.jgch-url{margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(127,127,127,.14);font-size:15px;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
.jgr{display:block;font-size:15px;font-weight:500;opacity:.9;margin-top:2px}.jgr-box{margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(127,127,127,.14);font-size:17px;line-height:1.35}`;
function css() { if (typeof document === 'undefined' || document.getElementById('jgchCss')) return; const s = document.createElement('style'); s.id = 'jgchCss'; s.textContent = CSS; document.head.append(s); }

export const CHALLENGE_GAMES = [['bonus-round', '🎁', 'Bonus Round'], ['cryptograms', '🔐', 'Cryptograms'], ['calc-quest', '🧮', 'Calc Quest'], ['daily-five', '🖐️', 'Daily Five'], ['word-shake', '🔠', 'Word Shake'], ['treat-tray', '🍪', 'Treat Tray'], ['word-garden', '🌻', 'Word Garden'], ['draw-guess', '🎨', 'Draw & Guess', true], ['dogdoku', '🐶', 'Sudogku'], ['secret-agents', '🕵️', 'Secret Agents'], ['mind-meter', '🎯', 'Mind Meter', true], ['two-truths', '🤥', 'Two Truths & a Lie'], ['comet-keys', '☄️', 'Comet Keys'], ['mind-match', '🧠', 'Mind Match', true], ['letter-lists', '📝', 'Letter Lists', true]];
// Games played together, not against each other (🕵️ Secret Agents for two): w and l are missions won and lost together.
export const TOGETHER = new Set(['secret-agents']);
// ⚔️ The Challenges page (challenges/) lists every game in CHALLENGE_GAMES, with this line under its name (a game that isn't here gets a plain one).
// Its 📬 Challenge button opens <folder>/?challenge=<friend's id>, or ?challenge=link for a 🔗 link (only games in NO_LINK can't make links).
export const CHALLENGE_ABOUT = {
  'bonus-round': 'Solve the same hidden phrase. Quicker wins the round.',
  cryptograms: 'Crack the same secret quote. Quicker wins the round.',
  'calc-quest': 'Reach the same number on a broken calculator. Quicker wins.',
  'daily-five': 'Guess the same 5 words. Fewest guesses wins.',
  'word-shake': 'Find words in the same letters. Most points wins.',
  'treat-tray': 'Solve the same treat puzzles from their clues. Quicker wins.',
  'word-garden': 'Take turns making words on one board. Highest score wins.',
  dogdoku: 'Find the same hidden dogs. Quicker wins.',
  'draw-guess': 'Draw a picture for your friend, then guess theirs.',
  'mind-match': 'Pick the same pictures for each other’s words. A team game: beat your best together.',
  'secret-agents': 'One gives a clue, the other finds the agents.',
  'mind-meter': 'Take turns giving clues for a secret spot. A team game: beat your best together.',
  'two-truths': 'Write 2 truths and a fib, then find the fib in theirs.',
  'comet-keys': 'Type the same lines. Quicker wins, and mistakes cost 2 seconds.',
  'letter-lists': 'Same letter, same list. A team game: every answer you both wrote is a point.',
};
export const NO_LINK = new Set(['word-garden']);

// 👤 a player's profile page (only you and their friends can open it; everyone you can challenge is a friend)
export const profileHref = (id) => new URL(`../../profile/?u=${encodeURIComponent(id)}`, import.meta.url).href;
// The opponent's face and name on a challenge's own screen, as a link to their profile. cls: the game's class for that side of its "you vs them" block.
export function themLink(them, face, cls = '') { css(); return `<a class="jgch-them ${cls}" href="${esc(profileHref(them.id))}" aria-label="${esc(them.name)}’s profile">${face}<span>${esc(them.name)}</span></a>`; }

// The list. items: [{ id, them: { id, name }, note, rec, go, hot }], already in order (your turn first, then waiting, then finished).
// note and rec are html (escape names in them). attr: the game's click attribute ('du' gives data-du="open" data-v="<id>"); face(id): that player's avatar html.
// A tap on the face opens their 👤 profile, anywhere else on the row opens the challenge.
export function challengesHTML(items, { attr, face }) {
  if (!items?.length) return ''; css();
  return items.map((i) => `<div class="jgch-row ${i.hot ? 'hot' : ''}"><a class="jgch-av" href="${esc(profileHref(i.them.id))}" aria-label="${esc(i.them.name)}’s profile">${face(i.them.id)}</a><button class="jgch-open" data-${attr}="open" data-v="${esc(i.id)}"><span class="jgch-t"><b>${esc(i.them.name)}</b><small>${i.note}</small>${i.left ? `<small class="jgch-left">⏰ ${esc(i.left)}</small>` : ''}${i.rec ? `<small>${i.rec}</small>` : ''}</span><span class="jgch-go">${i.go}</span></button></div>`).join('');
}
// A row's second line: the record against them in this game, when the records have loaded
export function rowRecord(rv, them) { if (!rv?.ready) return ''; const r = rv.get(them.id), t = rivalShort(r, them.name); return `⚔️ ${esc(t || 'Your first challenge together')}`; }
// ---------------------------------------------------------------- ⏰ time limits and 🔗 links (async.js, time_limits.sql, guests.sql)
const LIMIT_NAMES = { 24: '1 day', 72: '3 days', 168: '1 week' };
// The New challenge screen's "⏰ Time for each move" buttons: data-<attr>="limit" data-v="24 | 72 | 168"
export function limitHTML(h, attr) { css(); return `<div class="jgch-lim"><h3>⏰ Time for each move</h3><div class="jgch-seg">${Object.entries(LIMIT_NAMES).map(([v, n]) => `<button data-${attr}="limit" data-v="${v}" aria-pressed="${+h === +v}">${n}</button>`).join('')}</div></div>`; }
// Under the friends: send a link instead (for someone without an account, or anyone). data-<attr>="who" data-v="link"
export function linkPickHTML(on, attr) { css(); return `<button class="jgch-link ${on ? 'on' : ''}" data-${attr}="who" data-v="link" aria-pressed="${!!on}"><span class="jgch-av">🔗</span><span>Send a link<small>For someone without an account. They can play as a guest.</small></span><b>${on ? '✅' : ''}</b></button>`; }
// My links nobody has opened yet, in the 📬 box: 📤 shares again (data-<attr>="relink"), ✖ takes it back (data-<attr>="unlink")
export function linkRowsHTML(links, attr) {
  if (!links?.length) return ''; css();
  return links.map((l) => { const h = (Date.parse(l.expiresAt) - Date.now()) / 3600000, left = h >= 36 ? `${Math.round(h / 24)} days left` : h >= 1.5 ? `${Math.round(h)} hours left` : 'Less than an hour left';
    return `<div class="jgch-link"><span class="jgch-av">🔗</span><span>Link sent<small>Waiting for someone to open it · ${left}</small></span><button class="jgch-x" data-${attr}="relink" data-v="${esc(l.token)}" aria-label="Share the link again">📤</button><button class="jgch-x" data-${attr}="unlink" data-v="${esc(l.token)}" aria-label="Take the link back">✖</button></div>`; }).join('');
}
// The screen after making a link: share it. data-<attr>="share" shares; the link is shown too, to copy by hand.
export function linkSentHTML(url, said, attr) { css(); return `<h2>🔗 Your challenge link is ready</h2><p>Send it to anyone. Whoever opens it first plays you, even without an account.</p><button class="wide go" data-${attr}="share">📤 Send the link</button>${said ? `<p><b>${esc(said)}</b></p>` : ''}<p class="jgch-url">${esc(url)}</p>`; }
export const sharedSaid = (how) => (how === 'copied' ? '✅ Copied! Paste it in a message.' : how === 'shared' ? '✅ Sent!' : '');
// A finished challenge that ran out of time: "⏰ Shai ran out of time." (st.late; st.quit is who, -1 when both did)
export function lateText(st, k, name) { if (!st?.late) return ''; return st.quit === k ? '⏰ You ran out of time.' : st.quit >= 0 ? `⏰ ${esc(name)} ran out of time.` : '⏰ Time ran out for both of you.'; }

// Has this player ever had a challenge in this game? (then the box skips the explanation)
export const veteran = (games, rv) => !!(games?.length || rv?.map?.size);
// Keep finished challenges for a day after they ended, and the newest few at most
export const recent = (games, n = 3) => games.filter((g) => g.status === 'done' && Date.now() - Date.parse(g.updatedAt || 0) < DAY).slice(0, n);

// r: one line of jg_rivals() (or nothing: no finished challenges yet). name: the friend's name, as typed (escaped here).
export function rivalText(r, name) {
  const n = name; if (!r || !(r.w + r.l + r.t)) return { rec: `Your first challenge with ${n}`, streak: '' };
  if (TOGETHER.has(r.game)) {
    const k = +r.n || 1, all = r.w + r.l;
    return { rec: `You and ${n} won ${r.w} of ${all} together`, streak: r.s === 'w' ? (k > 1 ? `🔥 ${k} wins in a row` : 'You won the last one') : k > 1 ? `The last ${k} got away` : 'The last one got away' };
  }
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

// Short, for a row: the 👥 Friends list (all games together, with "📬 Challenges: " in front) and a challenge's row. Nothing before your first finished challenge.
export function rivalShort(r, name) {
  if (!r || !(r.w + r.l + r.t)) return '';
  if (TOGETHER.has(r.game)) { const k = +r.n || 1; return `Won ${r.w} of ${r.w + r.l} together${r.s === 'w' && k > 1 ? ` · 🔥 ${k} in a row` : ''}`; }
  const rec = r.w > r.l ? `You lead ${r.w}–${r.l}` : r.l > r.w ? `${name} leads ${r.l}–${r.w}` : `Even at ${r.w}–${r.l}`, k = +r.n || 1;
  const streak = k < 2 ? '' : r.s === 'w' ? ` · 🔥 you’ve won ${k} in a row` : r.s === 'l' ? ` · 🔥 ${name} has won ${k} in a row` : '';
  return `${rec}${streak}`;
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
