// The medal case on the Leaderboard page: every game's medals (stats/supabase/medals.sql), the ones
// you've earned with their dates, and a 📤 Share button that makes a picture of a medal.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TIERS = [null,
  { name: 'Bronze', c: '#e0a064', c2: '#b8733a' },
  { name: 'Silver', c: '#d9e1ea', c2: '#9aa7b5' },
  { name: 'Gold', c: '#ffd54a', c2: '#e0a300' },
  { name: 'Diamond', c: '#9be9ff', c2: '#3fb6e0' }];
const SITE = 'James Games';
const siteUrl = () => location.host + location.pathname.replace(/stats\/.*$/, '');

export const medals = { defs: [], byId: new Map(), mine: new Map(), counts: {}, ok: false, error: '' };

// defs for everyone; my medals (and a catch-up check) when signed in.
export async function loadMedals(sb, me) {
  medals.ok = false; medals.error = '';
  try {
    const [d, c] = await Promise.all([sb.rpc('jg_medal_list'), sb.rpc('jg_medal_counts')]);
    if (d.error) throw d.error;
    medals.defs = d.data || [];
    medals.byId = new Map(medals.defs.map((m) => [m.id, m]));
    medals.counts = c.data || {};
    medals.mine = new Map();
    if (me) {
      let r = await sb.rpc('jg_my_medals');
      if (r.error) r = await sb.rpc('jg_medals_of', { p: me }); // signed in on another game but the session ran out
      for (const x of r.data || []) medals.mine.set(x.medal, x);
    }
    medals.ok = true;
  } catch (e) {
    medals.error = /PGRST202|could not find|does not exist/i.test(`${e?.code} ${e?.message}`)
      ? 'Medals aren’t switched on yet. A grown-up needs to run stats/supabase/medals.sql in Supabase.'
      : 'Couldn’t load medals. Check the internet and tap 🔄.';
  }
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const dateLine = (got) => (got.early ? `Earned by ${fmtDate(got.earnedAt)}` : `Earned ${fmtDate(got.earnedAt)}`);

export function medalDisc(m, size = 92) {
  const t = TIERS[m.tier] || TIERS[1];
  return `<span class="mdisc" style="--mc:${t.c};--mc2:${t.c2};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.46)}px">${m.ico}</span>`;
}

// games: the Leaderboard page's GAMES list ({ key, name, emoji, color }). fold, foldAll: that page's folding parts.
export function medalCaseHTML(games, played, fold, foldAll) {
  if (!medals.ok) return `<div class="msg">${esc(medals.error || '⏳ Loading medals…')}</div>`;
  const total = medals.defs.length, have = medals.mine.size;
  const shelves = games.map((g) => {
    const list = medals.defs.filter((m) => m.game === g.key);
    const got = list.filter((m) => medals.mine.has(m.id));
    return { g, list, got };
  }).filter((s) => s.list.length)
    .sort((a, b) => b.got.length - a.got.length || (played(b.g.key) - played(a.g.key)) || a.g.name.localeCompare(b.g.name));
  const shelf = ({ g, list, got }) => fold(`medal.${g.key}`, `${g.emoji} ${esc(g.name)}`, `${got.length} of ${list.length}`, `<div class="medalrow">${list.map((m) => {
        const mine = medals.mine.get(m.id);
        return mine
          ? `<button class="medal got" data-medal="${esc(m.id)}">${medalDisc(m)}<b>${esc(m.name)}</b><small>${esc(fmtDate(mine.earnedAt))}</small></button>`
          : `<div class="medal locked">${medalDisc(m)}<b>${esc(m.name)}</b><small>${esc(m.need)}</small></div>`;
      }).join('')}</div>`, { cls: 'shelf', style: `--c:${g.color}` });
  const started = shelves.filter((s) => s.got.length || played(s.g.key));
  const notYet = shelves.filter((s) => !s.got.length && !played(s.g.key));
  const recent = [...medals.mine.values()].sort((a, b) => b.earnedAt.localeCompare(a.earnedAt)).slice(0, 6)
    .map((x) => medals.byId.get(x.medal)).filter(Boolean);
  return `<div class="tiles" style="margin-bottom:6px">
      <div class="tile"><div class="ico">🏅</div><div class="big">${have}</div><div class="lab">medals earned</div></div>
      <div class="tile"><div class="ico">🎯</div><div class="big">${total - have}</div><div class="lab">still to win</div></div>
      ${[4, 3].map((t) => `<div class="tile"><div class="ico">${medalDisc({ ico: t === 4 ? '💎' : '🥇', tier: t }, 40)}</div><div class="big">${[...medals.mine.keys()].filter((id) => medals.byId.get(id)?.tier === t).length}</div><div class="lab">${TIERS[t].name.toLowerCase()} medals</div></div>`).join('')}
    </div>
    ${foldAll}
    ${recent.length ? fold('newest', '✨ Newest medals', '', `<div class="medalrow big">${recent.map((m) => { const x = medals.mine.get(m.id); const g = games.find((q) => q.key === m.game); return `<button class="medal got" data-medal="${esc(m.id)}">${medalDisc(m, 110)}<b>${esc(m.name)}</b><small>${g ? g.emoji + ' ' + esc(g.name) : ''} · ${esc(fmtDate(x.earnedAt))}</small></button>`; }).join('')}</div>
      <p class="soft2">Tap a medal to see it big and 📤 share it.</p>`, { open: true }) : '<div class="msg">No medals yet. Play a game while signed in and win your first one! 💪</div>'}
    ${started.length ? fold('case', '🏅 Medal case', '', started.map(shelf).join(''), { open: true }) : ''}
    ${notYet.length ? fold('totry', '🔒 Games to try', notYet.length, notYet.map(shelf).join(''), { open: false }) : ''}`;
}

// The big view of one medal, with Share.
export function openMedal(id, games, playerName) {
  const m = medals.byId.get(id), got = medals.mine.get(id);
  if (!m || !got) return;
  const g = games.find((q) => q.key === m.game) || { name: '', emoji: '', color: '#4c6ef5' };
  const ov = document.createElement('div');
  ov.className = 'mov';
  ov.innerHTML = `<div class="mpanel" style="--c:${g.color}">
    <div class="mbig">${medalDisc(m, 190)}</div>
    <div class="mtier">${TIERS[m.tier].name} medal</div>
    <h2>${esc(m.name)}</h2>
    <p class="mgame">${g.emoji} ${esc(g.name)}</p>
    <p>${esc(m.need)}</p>
    <p class="mdate">🗓️ ${esc(dateLine(got))}</p>
    <div class="mbtns"><button class="mbtn share" data-x="share">📤 Share</button><button class="mbtn" data-x="close">✖ Close</button></div>
    <p class="mnote" hidden></p></div>`;
  document.body.append(ov);
  const close = () => ov.remove();
  ov.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (e.target === ov || x === 'close') close();
    if (x === 'share') shareMedal(m, got, g, playerName, ov.querySelector('.mnote'));
  });
}

/* ───────── the picture ───────── */
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold",system-ui,-apple-system,sans-serif';
function fitText(ctx, text, maxW, size, weight = 800) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${TEXT_FONT}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 20);
}
export function drawMedalCard(m, got, g, playerName) {
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), t = TIERS[m.tier] || TIERS[1];
  // background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, g.color); bg.addColorStop(1, '#1b2a4a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.08; ctx.fillStyle = '#fff';
  for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.arc((i * 263) % W, (i * 397) % H, 40 + (i * 37) % 90, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  // site name
  ctx.font = `800 64px ${TEXT_FONT}`; ctx.fillText(SITE, W / 2, 110);
  ctx.font = `600 32px ${TEXT_FONT}`; ctx.globalAlpha = 0.8; ctx.fillText(`${t.name} medal`.toUpperCase(), W / 2, 175); ctx.globalAlpha = 1;
  // ribbon (a neck ribbon above the medal)
  const cx = W / 2, cy = 540, R = 220;
  for (const [dx, col] of [[-1, g.color], [1, '#ffffff']]) {
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx + dx * 230, 220); ctx.lineTo(cx + dx * 120, 220);
    ctx.lineTo(cx - dx * 20, cy - R + 60); ctx.lineTo(cx + dx * 100, cy - R + 60); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  // disc
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
  const dg = ctx.createRadialGradient(cx - 70, cy - 80, 20, cx, cy, R);
  dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.25, t.c); dg.addColorStop(1, t.c2);
  ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.stroke();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.arc(cx, cy, R - 34, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `210px ${EMOJI_FONT}`; ctx.fillText(m.ico, cx, cy + 12);
  // words
  ctx.fillStyle = '#fff';
  fitText(ctx, m.name, W - 120, 92); ctx.fillText(m.name, W / 2, 880);
  fitText(ctx, `${g.emoji} ${g.name}`, W - 160, 52, 700); ctx.fillText(`${g.emoji} ${g.name}`, W / 2, 970);
  ctx.globalAlpha = 0.9;
  fitText(ctx, m.need, W - 160, 38, 600); ctx.fillText(m.need, W / 2, 1040);
  ctx.globalAlpha = 1;
  // who and when
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  ctx.beginPath(); ctx.roundRect(110, 1110, W - 220, 150, 36); ctx.fill();
  ctx.fillStyle = '#fff';
  fitText(ctx, playerName || '', W - 280, 50); ctx.fillText(playerName || '', W / 2, 1160);
  fitText(ctx, `🗓️ ${dateLine(got)}`, W - 280, 38, 600); ctx.fillText(`🗓️ ${dateLine(got)}`, W / 2, 1220);
  ctx.globalAlpha = 0.7; ctx.font = `600 30px ${TEXT_FONT}`; ctx.fillText(`🎮 ${siteUrl()}`, W / 2, 1305); ctx.globalAlpha = 1;
  return cv;
}

async function shareMedal(m, got, g, playerName, note) {
  const cv = drawMedalCard(m, got, g, playerName);
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  const file = new File([blob], `${m.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-medal.png`, { type: 'image/png' });
  const text = `I earned the ${m.name} medal in ${g.name} on ${SITE}! 🏅`;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${m.name} medal`, text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  // no share sheet here (most computers): show the picture with a save button
  const url = URL.createObjectURL(blob);
  note.hidden = false;
  note.innerHTML = `<img src="${url}" alt="${esc(m.name)} medal picture" style="width:100%;border-radius:16px;margin-top:10px">
    <a class="mbtn share" href="${url}" download="${esc(file.name)}" style="margin-top:10px">💾 Save picture</a>`;
}
