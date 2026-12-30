// 🧩 Firework Night's show builder: put groups of fireworks in order, and the times work themselves out.
// What a step is and how a list of steps becomes a show are in engine.js (COMBOS, stepEvents, buildShow, suggest);
// this file is only the screen. The steps being worked on are kept on this device (KEY), so nothing is lost.
import * as E from './engine.js';
import { $, esc, box, toast } from '../pinochle/js/kidkit.js';
const { K, KINDS, COLORS, SCENES } = E, KEY = 'fireworkNight.build';
const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const dot = (c) => (c < 0 ? '🎲' : `<i style="--c:${COLORS[c][1]}${c === E.RAINBOW ? ';background:conic-gradient(#ff3b30,#ffd34d,#38f06a,#2fe6e0,#3d7bff,#a855ff,#ff3b30)' : ''}"></i>`);
let S = { steps: [] }, api = null;
try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (Array.isArray(d?.steps)) S.steps = d.steps.filter((s) => s && typeof s.g === 'string').slice(0, 60); } catch (e) { /* */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ steps: S.steps })); } catch (e) { /* */ } };
// how a step looks in the list
function about(st, i) {
  if (st.g === 'word') return ['🔤', `<button class="wname" data-b="word" data-i="${i}">“${esc(E.wordText(st.w))}” ✏️</button>`];
  if (st.g === 'fin' || st.g === 'one') return [KINDS[st.k]?.[1] || '❓', esc(KINDS[st.k]?.[2] || '') + (st.g === 'one' ? ' ×3' : '')];
  const g = E.COMBOS.find((x) => x[0] === st.g); return g ? [g[1], g[2]] : ['❓', '?'];
}
export function openBuilder(a) { api = a; show(); }
const show = () => { $('build').hidden = false; document.body.classList.add('building'); draw(); }, shut = () => { $('build').hidden = true; document.body.classList.remove('building'); };
export const building = () => !$('build').hidden;
function made() { return E.buildShow(S.steps, api.sky.scene); }
function draw() {
  const { show, starts, count } = made(), len = E.lengthOf(show.ev), sc = SCENES[api.sky.scene];
  $('build').innerHTML = `<div class="bhead"><h2>🧩 Build a show</h2><button class="ic" data-b="place" aria-label="Change the place">${sc[1]}</button><button class="ic" data-b="close" aria-label="Close">✖</button></div>
    <p class="bsum">${S.steps.length ? `${S.steps.length} step${S.steps.length === 1 ? '' : 's'} · ${count} firework${count === 1 ? "" : "s"} · ${clock(len)} · at the ${esc(sc[2])}` : 'Add groups of fireworks in the order you want them. The spacing is done for you!'}</p>
    <ol class="steps">${S.steps.map((st, i) => { const [e, n] = about(st, i), gp = E.GAPS[st.gap] || E.GAPS[2]; return `<li>
      <div class="r1"><span class="t">${clock(starts[i] || 0)}</span><span class="e">${e}</span><b>${n}</b>${st.g === 'fin' || st.g === 'word' || st.g === 'one' || E.COMBOS.find((x) => x[0] === st.g) ? `<button class="col" data-b="col" data-i="${i}" aria-label="Color">${dot(st.c ?? -1)}</button>` : ''}</div>
      <div class="r2">${E.chained(S.steps, i) ? '<span class="gap link">🔗 Keeps going</span>' : i ? `<button class="gap" data-b="gap" data-i="${i}">${gp[0]} ${gp[1]}</button>` : '<span class="gap first">▶️ First</span>'}<button data-b="up" data-i="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>⬆️</button><button data-b="down" data-i="${i}" aria-label="Move down" ${i < S.steps.length - 1 ? '' : 'disabled'}>⬇️</button><button data-b="copy" data-i="${i}" aria-label="Do it again">➕</button><button data-b="del" data-i="${i}" aria-label="Take out">🗑️</button></div></li>`; }).join('')}</ol>
    <div class="badd"><button class="wide go" data-b="add">➕ Add</button><button class="wide" data-b="suggest">✨ ${S.steps.length ? 'Suggest the next one' : 'Make one for me'}</button></div>
    <div class="bfoot"><button data-b="watch" ${count ? '' : 'disabled'}>▶️ Watch</button><button class="go" data-b="done" ${count ? '' : 'disabled'}>✅ Done</button>${S.steps.length ? '<button data-b="clear">🧹 Start over</button>' : ''}</div>`;
}
function add(st) {
  const { count, show } = made(), more = E.stepEvents(st).length;
  if (count + more > E.MAX) { toast('That’s a full show!', 2400); return false; } if (E.lengthOf(show.ev) > E.MAX_MS - 15000) { toast('That’s as long as a show can be!', 2400); return false; }
  S.steps.push({ gap: 2, c: -1, ...st }); keep(); draw(); const l = $('build').querySelector('.steps li:last-child'); l?.scrollIntoView({ block: 'nearest' }); l?.classList.add('new'); return true;
}
// ➕ what can go in a step: a group, three of one kind, a word or a finale
function picker() {
  const g = (b) => `<div class="allk">${b}</div>`, d = box(`<h2>➕ Add to the show</h2><h3>🎁 Groups</h3>${g(E.COMBOS.map(([id, e, n]) => `<button data-add="g:${id}"><span>${e}</span>${n}</button>`).join(''))}
    <h3>🔤 A word</h3>${g('<button data-add="word"><span>✏️</span>Type a word</button>')}
    <h3>💥 Finales</h3><p class="bhint">Add 2 or 3 in a row and they join into one long finale that keeps getting bigger.</p>${g(E.FINALES.map((k) => `<button data-add="f:${k}"><span>${KINDS[k][1]}</span>${KINDS[k][2]}</button>`).join(''))}
    ${E.GROUPS.map(([n, l]) => `<h3>${n} <small>(three across)</small></h3>${g(l.map((k) => `<button data-add="k:${k}"><span>${KINDS[k][1]}</span>${KINDS[k][2]}</button>`).join(''))}`).join('')}`, [['↩️ Back', null]]), was = d.onclick;
  d.onclick = (e) => {
    const v = e.target.closest('[data-add]')?.dataset.add; if (!v) return was(e); d.close();
    if (v === 'word') wordStep(); else if (v.startsWith('g:')) add({ g: v.slice(2) }); else if (v.startsWith('f:')) add({ g: 'fin', k: +v.slice(2) }); else add({ g: 'one', k: +v.slice(2) });
  };
}
function wordStep(i) {
  const old = i == null ? '' : S.steps[i].w || '';
  box(`<h2>🔤 Type a word</h2><p>A name, a word or a short message.</p><input id="bWord" class="wordin" maxlength="${E.WORD_MAX}" value="${esc(old)}" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="done" aria-label="Your word">`, [['✅ Add it', () => go($('bWord').value), 'go'], ['↩️ Back', null]]);
  const inp = $('bWord'); inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('dlg').close(); go(inp.value); } }; setTimeout(() => inp.focus(), 60);
  function go(v) { const t = E.wordText(v); if (!t) { toast('Type some letters first!'); return; } if (!E.wordOk(t)) { toast('Let’s pick a different word.', 2600); return; } if (i == null) add({ g: 'word', w: t }); else { S.steps[i].w = t; keep(); draw(); } }
}
$('build').addEventListener('click', (e) => {
  const b = e.target.closest('[data-b]'); if (!b || b.disabled) return; const i = +b.dataset.i, st = S.steps[i]; api.snd.wake();
  switch (b.dataset.b) {
    case 'close': shut(); api.closed(); break;
    case 'place': api.places(() => draw()); break;
    case 'add': picker(); break;
    case 'suggest': if (S.steps.length) add(E.suggest(S.steps)); else { S.steps = E.suggestShow(); keep(); draw(); toast('✨ Here’s a show to start from. Change anything!', 2800); } break;
    case 'gap': st.gap = ((E.GAPS[st.gap] ? st.gap : 2) + 1) % E.GAPS.length; keep(); draw(); break;
    case 'col': st.c = (st.c ?? -1) + 1 >= COLORS.length ? -1 : (st.c ?? -1) + 1; keep(); draw(); break;
    case 'up': case 'down': { const j = b.dataset.b === 'up' ? i - 1 : i + 1; [S.steps[i], S.steps[j]] = [S.steps[j], S.steps[i]]; keep(); draw(); break; }
    case 'copy': if (add({ ...st, gap: 2 })) { S.steps.splice(i + 1, 0, S.steps.pop()); keep(); draw(); } break;
    case 'word': wordStep(i); break;
    case 'del': S.steps.splice(i, 1); keep(); draw(); break;
    case 'clear': box('<h2>Start over?</h2><p>This takes every step out.</p>', [['Keep them', null, 'go'], ['🧹 Start over', () => { S.steps = []; keep(); draw(); }]]); break;
    case 'watch': shut(); api.watch(made().show, show); break;
    case 'done': shut(); api.done(made().show); break;
  }
});
export const _forTests = { S, made };
