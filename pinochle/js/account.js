// Player accounts and lifetime stats, stored in the game's own Supabase project.
// People sign in with just a name and a PIN: behind the scenes the name becomes a
// pretend email address (no email is ever sent), like the family's other apps do.
import { countBytes, countCall } from './meter.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'pinochle.account';
const EMAIL_DOMAIN = 'players.clabyosh-pinochle.app';

const configured = !/PASTE_/.test(SUPABASE_URL + SUPABASE_KEY) && !!window.supabase;
// counts about how much data comes from Supabase, for the owner's 🚦 Limits (meter.js)
const counted = async (...a) => {
  if (String(a[0]?.url || a[0]).includes('/functions/v1/')) countCall();
  const r = await fetch(...a);
  try { r.clone().arrayBuffer().then((b) => countBytes(b.byteLength + 600), () => {}); } catch (e) { /* only a count */ }
  return r;
};
const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'pinochle-auth' },
  global: { fetch: counted },
}) : null;

// Tile Tycoon reuses this same client for its stats, so both games share one sign-in.
export { sb as supabaseClient };
if (sb) import('./live.js').then((m) => m.watchConnection(sb)).catch(() => {});   // 🟢 counts live connections for the owner

export const account = {
  user: null, // { id, name }
  load() { try { this.user = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* */ } },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.user)); } catch { /* */ } },
  clear() { this.user = null; try { localStorage.removeItem(KEY); } catch { /* */ } },
  get enabled() { return configured; },
};
account.load();
if (sb) import('./bricks.js').then((m) => m.watchReports(sb, account)).catch(() => {});   // 🧱 shows the Bricks a finished game paid
try { if (sb && sessionStorage.getItem('jg.turnRun')) import('./turnrun.js').then((m) => m.watchTurns(sb, account)).catch(() => {}); } catch (e) { /* */ }   // ▶️ your turns in a row (from 🔔 Your move)

// jg_name_email() in stats/supabase/change_name.sql must give the same answer.
export function emailFor(name) {
  const n = String(name || '').trim().toLowerCase();
  let slug = n.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length < 2 || slug !== n.replace(/\s+/g, '-')) {
    // names with other characters: encode them so every name maps to its own address
    slug = 'u' + [...new TextEncoder().encode(n)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${slug}@${EMAIL_DOMAIN}`;
}
// Supabase needs 6+ characters; a short PIN is padded the same way every time.
const passwordFor = (pin) => `clabyosh-${pin}`;
const cleanName = (n) => String(n || '').trim().replace(/\s+/g, ' ');

function friendly(error) {
  const m = error?.message || String(error);
  if (/already registered|already exists/i.test(m)) return 'That name is taken. Sign in instead, or pick another name.';
  if (/invalid login credentials/i.test(m)) return 'Name or PIN is wrong.';
  if (/failed to fetch|network/i.test(m)) return 'Could not reach the stats server. Check your connection.';
  if (/rate limit/i.test(m)) return 'Too many tries — wait a minute and try again.';
  return m;
}

async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(friendly(error));
  return data;
}

// The player's own row (stats/supabase/players_own_row.sql lets them read just that one).
async function loadProfile(userId, fallbackName) {
  const { data, error } = await sb.from('pinochle_players').select('id, name, avatar').eq('id', userId).maybeSingle();
  if (error) throw new Error(friendly(error));   // not the same as "no row": never save a name because a read failed
  if (data) return data;
  if (fallbackName) return rpc('pinochle_set_name', { p_name: fallbackName });
  return null;
}

export async function signIn(rawName, pin, create) {
  if (!sb) throw new Error('Accounts are not set up yet.');
  if (create && account.user?.guest) return keepGuest(rawName, pin);   // 👤 a guest making their account keeps everything
  const name = cleanName(rawName);
  if (name.length < 2 || name.length > 20) throw new Error('Name must be 2–20 characters.');
  if (!pin || String(pin).length < 4) throw new Error('PIN must be at least 4 characters.');
  const email = emailFor(name), password = passwordFor(pin);
  let userId;
  if (create) {
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw new Error(friendly(error));
    if (!data.session) throw new Error('Account created, but the project asks for email confirmation. In Supabase, turn off Authentication → Sign In / Providers → Email → "Confirm email", then sign in.');
    if (data.user?.identities && data.user.identities.length === 0) throw new Error('That name is taken. Sign in instead, or pick another name.');
    userId = data.user.id;
    try {
      account.user = await rpc('pinochle_set_name', { p_name: name });
    } catch (e) { await sb.auth.signOut(); throw e; }
  } else {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(friendly(error));
    userId = data.user.id;
    // the PIN was right, so a failed read mustn't keep them out: go in with the name they typed, and verify() gets the rest
    account.user = await loadProfile(userId, name).catch(() => ({ id: userId, name }));
  }
  account.user = { id: account.user.id, name: account.user.name, avatar: account.user.avatar || null };
  account.save();
  return account.user;
}

// ---------------------------------------------------------------- 👤 guests (stats/supabase/guests.sql)
// A guest plays with Supabase's anonymous sign-in: a real account id, kept only in this browser, with the name they picked.
// account.user.guest is true for them. Needs "Allow anonymous sign-ins" switched on in Supabase.
export async function signInGuest(rawName) {
  if (!sb) throw new Error('Accounts are not set up yet.');
  const name = cleanName(rawName);
  if (name.length < 2 || name.length > 20) throw new Error('Name must be 2–20 characters.');
  let { data } = await sb.auth.getSession();
  if (!data.session?.user?.is_anonymous) {
    if (data.session) await sb.auth.signOut().catch(() => {});
    const r = await sb.auth.signInAnonymously();
    if (r.error) throw new Error(/anonymous sign-ins are disabled|disabled/i.test(r.error.message) ? 'Playing as a guest isn’t switched on yet. Make a free account instead: just a name and a PIN.' : friendly(r.error));
  }
  const p = await rpc('jg_guest_start', { p_name: name });
  account.user = { id: p.id, name: p.name, avatar: p.avatar || null, guest: true };
  account.save();
  return account.user;
}
// The guest makes their account (a name and PIN, like everyone): the same account id, so their games and records stay.
export async function keepGuest(rawName, pin) {
  if (!sb || !account.user?.guest) throw new Error('Sign in first.');
  const name = cleanName(rawName);
  if (name.length < 2 || name.length > 20) throw new Error('Name must be 2–20 characters.');
  if (!pin || String(pin).length < 4) throw new Error('PIN must be at least 4 characters.');
  await rpc('jg_guest_check', { p_name: name });
  let r = await sb.auth.updateUser({ email: emailFor(name) });
  if (r.error) throw new Error(/already|exists/i.test(r.error.message) ? 'That name is taken. Pick another one.' : friendly(r.error));
  r = await sb.auth.updateUser({ password: passwordFor(pin) });
  if (r.error) throw new Error(friendly(r.error));
  await sb.auth.refreshSession().catch(() => {});
  const p = await rpc('jg_guest_keep', { p_name: name });
  account.user = { id: p.id, name: p.name, avatar: p.avatar || null };
  account.save();
  return account.user;
}

// ✏️ A new name for the signed-in account. Everything belongs to the account's id, so nothing is lost; from now on
// they sign in with the new name and the same PIN (stats/supabase/change_name.sql).
export async function changeName(rawName) {
  if (!sb || !account.user) throw new Error('Sign in first.');
  const name = cleanName(rawName);
  if (name.length < 2 || name.length > 20) throw new Error('Name must be 2–20 characters.');
  const p = await rpc('jg_change_name', { p_name: name, p_email: emailFor(name) });
  account.user = { id: p.id, name: p.name, avatar: p.avatar || null };
  account.save();
  return account.user;
}

export async function signOut() {
  try { await sb?.auth.signOut(); } catch { /* */ }
  account.clear();
}

export async function verify() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  if (!data.session) { account.clear(); return; }
  try {
    const p = await loadProfile(data.session.user.id, account.user?.name);
    if (p) { account.user = { id: p.id, name: p.name, avatar: p.avatar === undefined ? account.user?.avatar || null : p.avatar, ...(data.session.user.is_anonymous ? { guest: true } : {}) }; account.save(); }
  } catch { /* offline: keep the cached profile */ }
}

// Save the signed-in player's avatar (see avatar.js) on their account.
export async function setAvatar(a) {
  if (!sb || !account.user) throw new Error('Sign in first.');
  try {
    await rpc('pinochle_set_avatar', { p_avatar: a });
  } catch (e) {
    if (/pinochle_set_avatar|schema cache|does not exist/i.test(e.message)) throw new Error('Avatars aren\'t switched on yet. A grown-up needs to run pinochle/supabase/pinochle.sql in Supabase again.');
    if (/not signed in/i.test(e.message)) throw new Error('Your sign-in ran out. Sign out and back in, then try again.');
    throw e;
  }
  account.user = { ...account.user, avatar: a };
  account.save();
  return a;
}

// Report a finished game once (any signed-in player at the table may report; the server ignores duplicates).
export async function reportGame(v, mode) {
  if (!sb || !account.user || !v.gameOver || !v.gameId) return;
  if (!v.seats.some((s) => s.userId === account.user.id)) return;
  const doneKey = 'pinochle.reported';
  let done = [];
  try { done = JSON.parse(localStorage.getItem(doneKey) || '[]'); } catch { /* */ }
  if (done.includes(v.gameId)) return;
  const game = {
    id: v.gameId, mode, target: v.settings.target, startedAt: v.startedAt,
    winnerTeam: v.gameOver.winner, scores: v.scores, perPlayer: v.gameOver.paid ?? v.gameOver.perPlayer,
    players: v.seats.map((s) => ({ userId: s.userId || null, name: s.name.replace(' 🤖', ''), isBot: s.type === 'bot' })),
    rounds: v.history.map((r) => ({ dealer: r.dealer, bidder: r.bidder, bid: r.bid, trump: r.trump, made: r.made, forced: r.forced, meld: r.meldCounted || r.meld, cardPts: r.cardPts, gained: r.gained })),
  };
  try {
    await rpc('pinochle_report_game', { g: game });
    done.push(v.gameId);
    try { localStorage.setItem(doneKey, JSON.stringify(done.slice(-50))); } catch { /* */ }
    return true;
  } catch (e) { console.warn('report failed', e); return false; }
}

// ---------------------------------------------------------------- stats UI
const money = (m) => `${m < 0 ? '−' : ''}$${Math.abs(m).toFixed(2)}`;
const pctTxt = (p) => (p === null || p === undefined ? '—' : `${p}%`);
const ago = (t) => {
  if (!t) return '';
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function recordBar(wins, games) {
  const p = games ? Math.round((100 * wins) / games) : 0;
  return `<div class="rbar" title="${wins}-${games - wins}"><span style="width:${p}%"></span></div>`;
}

export async function renderStats(el, userId) {
  el.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const [d, players] = await Promise.all([userId ? rpc('pinochle_stats', { p: userId }) : null, rpc('pinochle_leaderboard')]);
    const lb = { players: players || [] };
    let html = '';
    if (d) {
      const s = d.summary;
      const mine = account.user && account.user.id === d.user.id;
      html += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
      if (!s.games) html += '<p class="muted">No finished games yet. Games are recorded when they end with a winner.</p>';
      html += `<div class="statgrid">
        <div class="stat"><b>${s.wins}–${s.losses}</b><span>record (${pctTxt(s.winPct)})</span></div>
        <div class="stat"><b>${s.onlineWins}–${s.onlineGames - s.onlineWins}</b><span>with real people</span></div>
        <div class="stat"><b>${money(Number(s.money))}</b><span>money</span></div>
        <div class="stat"><b>${pctTxt(s.bidMakePct)}</b><span>bids made (${s.bidsMade}/${s.bids})</span></div>
        <div class="stat"><b>${s.avgBid ?? '—'}</b><span>average bid when you took it</span></div>
        <div class="stat"><b>${s.bestBid ?? '—'}</b><span>biggest bid made</span></div>
        <div class="stat"><b>${s.opponentsSetBait}</b><span>times set opponents bait</span></div>
        <div class="stat"><b>${s.forced170}</b><span>stuck at 170 as dealer</span></div>
      </div>`;
      if (d.timeline.length > 1) {
        let w = 0;
        const pts = d.timeline.map((t, i) => { w += t.w; return Math.round((100 * w) / (i + 1)); });
        html += '<h4>Win % over time</h4><div class="spark">' + pts.map((p, i) => `<span title="Game ${i + 1}: ${p}%" style="height:${Math.max(4, p)}%" class="${d.timeline[i].w ? 'w' : 'l'}"></span>`).join('') + '</div>';
      }
      if (d.partners.length) {
        html += '<h4>Record with each partner</h4><table class="scoretable"><tr><th style="text-align:left">Partner</th><th>W–L</th><th>Win %</th><th></th></tr>';
        html += d.partners.map((p) => `<tr><td style="text-align:left">${p.user_id ? `<a href="#" data-player="${p.user_id}">${esc(p.name)}</a>` : esc(p.name)}</td><td>${p.wins}–${p.losses}</td><td>${pctTxt(p.winPct)}</td><td>${recordBar(p.wins, p.games)}</td></tr>`).join('');
        html += '</table>';
      }
      if (d.opponents.length) {
        html += '<h4>Record against each person</h4><table class="scoretable"><tr><th style="text-align:left">Opponent</th><th>W–L</th><th>Win %</th><th></th></tr>';
        html += d.opponents.map((p) => `<tr><td style="text-align:left"><a href="#" data-player="${p.user_id}">${esc(p.name)}</a></td><td>${p.wins}–${p.losses}</td><td>${pctTxt(p.winPct)}</td><td>${recordBar(p.wins, p.games)}</td></tr>`).join('');
        html += '</table>';
      }
      if (d.recent.length) {
        html += '<h4>Recent games</h4><table class="scoretable"><tr><th style="text-align:left">Date</th><th style="text-align:left">Partner</th><th>Score</th><th></th></tr>';
        html += d.recent.map((r) => `<tr><td style="text-align:left">${ago(r.ended_at)}${r.mode === 'solo' ? ' <small class="muted">solo</small>' : ''}</td><td style="text-align:left">${esc(r.partner)}<br><small class="muted">vs ${r.opponents.map(esc).join(' & ')}</small></td><td>${r.us}–${r.them}</td><td class="${r.won ? 'made' : 'bait'}">${r.won ? 'W' : 'L'}</td></tr>`).join('');
        html += '</table>';
      }
    }
    html += '<h4>Everyone</h4><table class="scoretable"><tr><th style="text-align:left">Player</th><th>W–L</th><th>Win %</th><th>Bids made</th><th>Money</th></tr>';
    html += lb.players.map((p) => `<tr><td style="text-align:left"><a href="#" data-player="${p.id}">${esc(p.name)}</a></td><td>${p.wins}–${p.losses}</td><td>${pctTxt(p.winPct)}</td><td>${pctTxt(p.bidMakePct)}</td><td>${money(Number(p.money))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No players yet.</td></tr>';
    html += '</table>';
    el.innerHTML = html;
    el.querySelectorAll('[data-player]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); renderStats(el, a.dataset.player); }));
  } catch (e) {
    el.innerHTML = `<p class="msg">${esc(e.message)}</p>`;
  }
}
