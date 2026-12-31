// 📬 Two Truths challenges: take turns with a friend, any time (pinochle/js/turns.js does the turns, lists and links).
// You write 2 true things and 1 fib about yourself; your friend picks the lie when they open it, then writes theirs for you.
// Points: 1 to the guesser for finding the lie, or 1 to the writer for fooling them. Most points after everyone's turns wins.
// A round's d: { s: [3 sentences], l: which one is the lie (0 to 2) }; a: the one they picked.
import { TakeTurns } from '../pinochle/js/turns.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NUM = ['1️⃣', '2️⃣', '3️⃣'];

export function twoTruthsChallenges({ E, changed, signIn }) {
  return new TakeTurns({
    game: 'two-truths', label: '🤥 Two Truths', bg: 'linear-gradient(160deg,#16467a,#0c2440)', changed, signIn,
    intro: 'Pick a friend. Write 2 true things about you and 1 fib. They find the lie when they can, then send theirs back. Fool them to score!',
    first: 'Write your first 3', make: 'Write your 3',
    give: (el, ctx) => new Promise((done) => {
      const t = ['', '', '']; let lie = null, err = '';
      const draw = () => {
        el.innerHTML = `<h2>✏️ Your 3 for ${esc(ctx.name)}</h2><p>${ctx.of ? `Set ${ctx.n} of ${ctx.of}. ` : ''}Write 2 true things about you and 1 fib, then tap 🤥 next to the fib.</p>
          ${t.map((x, i) => `<div class="ttc-w ${lie === i ? 'lie' : ''}"><textarea class="ttc-in" data-i="${i}" maxlength="${E.MAX_LEN}" rows="2" placeholder="${['I have been to the ocean', 'I can whistle', 'I once met a giraffe'][i]}" aria-label="Sentence ${i + 1}">${esc(x)}</textarea><button class="ttc-lie" data-m="lie" data-v="${i}" aria-pressed="${lie === i}" aria-label="This one is the lie">${lie === i ? '🤥' : '✅'}<small>${lie === i ? 'the fib' : 'true'}</small></button></div>`).join('')}
          ${err ? `<p class="tt-err" role="alert">${esc(err)}</p>` : ''}
          <button class="tt-b go" data-m="send">📬 Send my 3</button><button class="tt-b" data-m="back">☰ Back</button>`;
        for (const a of el.querySelectorAll('textarea')) a.oninput = () => { t[+a.dataset.i] = a.value; };
      };
      el.onclick = (e) => {
        const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
        if (m === 'lie') { lie = +b.dataset.v; err = ''; draw(); }
        if (m === 'back') { el.onclick = null; done(null); }
        if (m === 'send') { err = E.checkSet(t, lie); if (err) { draw(); return; } el.onclick = null; done({ s: t.map(E.clean), l: lie }); }
      };
      draw();
    }),
    guess: (el, d, ctx) => new Promise((done) => {
      el.innerHTML = `<h2>🤔 Which one is ${esc(ctx.name)}’s fib?</h2><p>Two are true. Tap the lie!</p>${d.s.map((x, i) => `<button class="ttc-pick" data-m="pick" data-v="${i}"><b>${NUM[i]}</b><span>${esc(x)}</span></button>`).join('')}<button class="tt-b" data-m="back">☰ Back</button>`;
      el.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; if (b.dataset.m === 'back') { el.onclick = null; done(null); } if (b.dataset.m === 'pick') { el.onclick = null; done(+b.dataset.v); } };
    }),
    points: (d, a) => (a === d.l ? [0, 1] : [1, 0]),
    reveal: (d, a, ctx) => {
      const right = a === d.l;
      const head = ctx.mine ? (right ? `🔎 ${esc(ctx.name)} found your fib` : `😄 You fooled ${esc(ctx.name)}!`) : right ? '🎉 You found the fib!' : `😅 ${esc(ctx.name)} fooled you!`;
      return `<h2>${head}</h2>${d.s.map((x, i) => `<div class="ttc-r ${i === d.l ? 'lie' : ''}"><b>${i === d.l ? '🤥' : '✅'}</b><span>${esc(x)}${i === a ? `<small>${ctx.mine ? `👆 ${esc(ctx.name)} picked this` : '👆 You picked this'}</small>` : ''}</span></div>`).join('')}
        <p style="font-size:20px"><b>+1 for ${right ? (ctx.mine ? esc(ctx.name) : 'you') : ctx.mine ? 'you' : esc(ctx.name)}</b></p>`;
    },
    line: (d) => `🤥 “${esc(d.s[d.l])}”`,
  });
}
export const TTC_CSS = `.ttc-w{display:flex;gap:8px;align-items:stretch;margin:8px 0}.ttc-in{flex:1;min-width:0;min-height:64px;padding:10px 12px;border:3px solid #cfc8e6;border-radius:16px;font:inherit;font-size:19px;color:#2b2540;background:#fff;resize:none}.ttc-in:focus{outline:none;border-color:#1a7f4b}
.ttc-w.lie .ttc-in{border-color:#e8590c}.ttc-lie{flex:none;width:76px;border:0;border-radius:16px;background:#eeeaf8;font:inherit;font-size:26px;cursor:pointer;color:#2b2540}.ttc-lie small{display:block;font-size:13px}.ttc-lie[aria-pressed=true]{background:#ffd8a8}
.ttc-pick{display:flex;gap:10px;align-items:center;width:100%;min-height:72px;margin:10px 0 0;padding:10px 14px;border:0;border-radius:18px;background:#eeeaf8;color:#2b2540;font:inherit;font-size:20px;text-align:left;cursor:pointer}.ttc-pick b{font-size:28px}.ttc-pick span,.ttc-r span{flex:1;min-width:0;overflow-wrap:anywhere}
.ttc-r{display:flex;gap:10px;align-items:center;margin:8px 0;padding:10px 12px;border-radius:16px;background:#e6fcf5;text-align:left;font-size:19px}.ttc-r.lie{background:#fff4e6}.ttc-r b{font-size:26px}.ttc-r small{display:block;font-size:15px;color:#5b5470}`;
