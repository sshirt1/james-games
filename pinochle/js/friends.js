// 👥 Friends and 📨 game invites, shared by every game and the home page.
// The database side is stats/supabase/friends.sql; notifications go through supabase/functions/jg-push.
//
// Friends: ask someone by their exact username, or tap ➕ on someone you played a game with. They say yes or no.
// Invites: the waiting room of every online game has a "📨 Invite friends" button (inviteButton() in lobbyhelp.js),
// which opens openInvite(). Friends get a 🔔 notification (if they turned them on) and see the invite in
// "📨 Invites" at the top of the home page, with a ▶️ Join button that opens the room.
// Starting a take-your-time game (Word Garden) picks from your friends (async.js friendPeople).
import { account, supabaseClient as sb, verify } from './account.js';
import { avatarHTML, rememberAvatar, onAvatars } from './avatar.js';
import { notifications } from './async.js';
import { giftState, sendGift } from './gifts.js';
import { Rivals, rivalShort } from './rivals.js';

// The games' names, for invites ("Ann invited you to play 🃏 Yaniv").
export const GAME_LABELS = {
  'bingo': '🎱 Bingo', 'brain-wager': '💡 Brain Wager', 'capture-the-flag': '🚩 Capture the Flag', 'casino': '♦️ Casino', 'chinese-patience': '🐉 Chinese Patience',
  'bonus-round-race': '🏁 Bonus Round Race', 'calc-quest-race': '🏁 Calc Quest Race', 'cryptograms-race': '🏁 Cryptogram Race', 'dogdoku-race': '🏁 Sudogku Race', 'doodle-telephone': '📞 Doodle Telephone', 'draw-guess': '🎨 Draw & Guess', 'family-game': '👨‍👩‍👧‍👦 The Family Game',
  'gem-hunt': '💎 Gem Hunt', 'germ-patrol': '🦠 Germ Patrol', 'island-builders': '🏝️ Island Builders', 'letter-dash': '🔤 Letter Dash',
  'letter-lists': '📝 Letter Lists', 'mind-match': '🧠 Mind Match', 'mind-meter': '🎯 Mind Meter', 'echo-cave': '🦇 Echo Cave', 'secret-agents': '🕵️ Secret Agents', 'fill-the-blank': '🖍️ Fill the Blank', 'if-you-were': '💭 If You Were…', 'surprise-slides': '📽️ Surprise Slides', 'pinochle': '♠️ Pinochle',
  'tile-tycoon': '🏢 Tile Tycoon', 'two-truths': '🤥 Two Truths & a Lie', 'word-garden': '🌻 Word Garden', 'word-shake': '🔠 Word Shake',
  'plate-spotter': '🚗 Plate Spotter',   // sharing a trip
  'yaniv': '🃏 Yaniv', 'vote': '🗳️ Vote on a game',
};
// This page's game folder, e.g. 'yaniv' for …/james-games/yaniv/.
export function thisGame() {
  const parts = location.pathname.split('/').filter((x) => x && !/\.html?$/.test(x));
  return parts.reverse().find((x) => GAME_LABELS[x]) || parts[0] || '';
}

async function rpc(fn, args) {
  if (!sb) throw new Error('Accounts aren’t available right now.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    const m = error.message || '';
    if (/jg_friend|jg_invite|jg_played|schema cache|Could not find the function/i.test(m)) throw new Error('Friends aren’t switched on yet.');
    if (/not signed in|JWT|Sign in first/i.test(m)) throw new Error('Sign in first.');
    throw new Error(m);
  }
  return data;
}
const keepAvatars = (list) => { for (const p of list || []) if (p.avatar) rememberAvatar(p.id, p.avatar); return list || []; };

// ---------------------------------------------------------------- the calls
export async function friendsList() {
  const r = await rpc('jg_friends_list');
  return { friends: keepAvatars(r?.friends), incoming: keepAvatars(r?.incoming), outgoing: keepAvatars(r?.outgoing) };
}
export const playedWith = async () => keepAvatars(await rpc('jg_played_with'));
// Ask by exact username ({ name }) or account id ({ id }). → { status: 'asked' | 'friends' | 'already' | 'waiting', id, name }
export async function askFriend({ name = null, id = null }) {
  const r = await rpc('jg_friend_ask', { p_name: name, p_id: id });
  if (r?.status === 'asked') sb.functions.invoke('jg-push', { body: { action: 'friend', to: r.id } }).catch(() => {});
  return r;
}
export const answerFriend = (id, yes) => rpc('jg_friend_answer', { p_id: id, p_yes: !!yes });
export const removeFriend = (id) => rpc('jg_friend_remove', { p_id: id });
// Invite friends (account ids) to a room. → { ids, skipped }
export async function sendInvites(to, { game, label, code }) {
  const r = await rpc('jg_invite', { p_to: to, p_game: game, p_label: label || GAME_LABELS[game] || game, p_code: String(code || '').toUpperCase() });
  if (r?.ids?.length) sb.functions.invoke('jg-push', { body: { action: 'invite', ids: r.ids } }).catch(() => {});
  return r;
}
// 👥 Invite everyone in one of my groups to a room. → { ids, skipped }
export async function sendGroupInvite(group, { game, label, code }) {
  const r = await rpc('jg_invite_group', { p_group: group, p_game: game, p_label: label || GAME_LABELS[game] || game, p_code: String(code || '').toUpperCase() });
  for (let i = 0; i < (r?.ids?.length || 0); i += 20) sb.functions.invoke('jg-push', { body: { action: 'invite', ids: r.ids.slice(i, i + 20) } }).catch(() => {});
  return r;
}
export const myInvites = () => rpc('jg_invites_mine');
export const dismissInvite = (id) => rpc('jg_invite_dismiss', { p_id: id });

// ---------------------------------------------------------------- the pop-up
const CSS = `
.fr-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(10,15,35,.6);display:flex;align-items:center;justify-content:center;padding:14px;
  font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.fr-ov[hidden]{display:none}
.fr-box{background:#fff;color:#1d2433;border-radius:22px;width:min(560px,100%);max-height:calc(100% - 10px);overflow:auto;padding:18px 18px 14px;
  box-shadow:0 18px 50px rgba(0,0,0,.4);text-align:left;font-size:18px;line-height:1.35}
.fr-box h2{margin:0 0 6px;font-size:26px}
.fr-box h3{margin:16px 0 8px;font-size:19px}
.fr-box p{margin:6px 0}
.fr-soft{color:#5b6475;font-size:16px}
.fr-row{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:14px;background:#f2f4fa;margin:6px 0;min-height:56px}
.fr-row.on{background:#d3f9d8;outline:3px solid #2bb673}
.fr-av{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-size:26px;flex:none;overflow:hidden;background:#e3e8f5}
.fr-nm{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-b{font:inherit;font-weight:800;font-size:17px;border:0;border-radius:14px;min-height:48px;padding:0 14px;cursor:pointer;color:#fff;background:#4c6ef5;
  box-shadow:0 3px 0 #364fc7;flex:none}
a.fr-b{display:inline-flex;align-items:center;text-decoration:none}
.fr-b:active{transform:translateY(2px);box-shadow:none}
.fr-b.go{background:#2bb673;box-shadow:0 3px 0 #1d7f50}
.fr-b.no{background:#868e96;box-shadow:0 3px 0 #5c636a}
.fr-b.red{background:#e03131;box-shadow:0 3px 0 #a51d1d}
.fr-b[disabled]{opacity:.5}
a.fr-nm{color:inherit;text-decoration:none}
@media (max-width:480px){.fr-who{display:none!important}}
.fr-big{display:block;width:100%;min-height:60px;font-size:20px;margin-top:12px}
.fr-add{display:flex;gap:8px}
.fr-add input{flex:1;min-width:0;font:inherit;font-size:19px;padding:0 12px;min-height:52px;border-radius:14px;border:2px solid #c5cde0}
.fr-msg{font-weight:700;margin:8px 0;color:#1d7f50}
.fr-msg.bad{color:#c92a2a}
.fr-rec{display:block;font-size:14px;font-weight:600;color:#5b6475;white-space:normal}
.fr-x{float:right;font:inherit;font-size:22px;border:0;background:#eef1f8;border-radius:50%;width:48px;height:48px;cursor:pointer}
`;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ov = null, box = null, view = null, onClosed = null;
function setup() {
  if (ov) return;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
  ov = document.createElement('div'); ov.className = 'fr-ov'; ov.hidden = true;
  ov.innerHTML = '<div class="fr-box" role="dialog" aria-modal="true"></div>';
  box = ov.firstElementChild;
  ov.addEventListener('click', (e) => {
    if (e.target === ov) { close(); return; }
    const b = e.target.closest('[data-fr]');
    if (b && !b.disabled) { e.stopPropagation(); onTap(b.dataset.fr, b.dataset.id || '', b); }
  });
  ov.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && e.target.id === 'frName') { e.preventDefault(); onTap('ask'); }
  });
  document.body.append(ov);
  onAvatars(() => { if (!ov.hidden) draw(); });
}
function close() { if (ov) ov.hidden = true; view = null; const f = onClosed; onClosed = null; if (f) try { f(); } catch (e) { /* */ } }
// 👤 a friend's profile page (profile/index.html)
const profileUrl = (id) => new URL(`../../profile/?u=${encodeURIComponent(id)}`, import.meta.url).href;
const face = (p) => `<span class="fr-av">${avatarHTML(p.id, '🙂', '40px')}</span>`;
const nameList = (names) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// state of the open pop-up: { kind: 'friends' | 'invite', lists, met, msg, bad, push, invite: { game, label, code }, pick: Set, confirm }
async function load() {
  const v = view;
  try {
    const [lists, met, push, groups, gifts] = await Promise.all([friendsList(), v.kind === 'friends' ? playedWith().catch(() => []) : [], notifications.status().catch(() => 'off'),
      v.kind === 'invite' ? import('./groups.js').then((m) => m.myGroups()).catch(() => []) : [], v.kind === 'friends' ? giftState().catch(() => null) : null,
      v.kind === 'friends' ? (v.rv = new Rivals('*')).load() : null]);   // ⚔️ each friend's record in challenges, every game together
    if (view !== v) return;
    Object.assign(v, { lists, met, push, gifts, loading: false, groups: (groups || []).filter((g) => g.status === 'member' && g.count > 1) });
  } catch (e) { if (view === v) Object.assign(v, { loading: false, msg: e.message, bad: true }); }
  draw();
}
function draw() {
  const v = view; if (!v) return;
  let h = '<button class="fr-x" data-fr="close" aria-label="Close">✖️</button>';
  if (v.kind === 'invite') h += inviteHTML(v); else if (v.kind === 'game') h += gameHTML(v); else h += friendsHTML(v);
  const keep = document.activeElement?.id === 'frName' ? document.getElementById('frName').value : null;
  box.innerHTML = h;
  if (keep != null) { const i = document.getElementById('frName'); i.value = keep; i.focus(); }
}
function signInHTML(what) {
  return `<p>Sign in with your James Games account to ${what}.</p><p class="fr-soft">Make one for free on the home page: tap 🔑 at the bottom.</p>
    <button class="fr-b go fr-big" data-fr="close">👍 OK</button>`;
}
function pushHTML(v) {
  if (v.push === 'off') return '<button class="fr-b fr-big" data-fr="push">🔔 Get a buzz when friends invite you</button>';
  if (v.push === 'install') return '<p class="fr-soft">🔔 Tip: add James Games to your Home Screen to get a buzz when friends invite you.</p>';
  if (v.push === 'on') return `<p class="fr-soft"><a href="${new URL('../../notifications/', import.meta.url).href}">🔔 Choose which notifications you get</a></p>`;
  return '';
}
function friendsHTML(v) {
  let h = '<h2>👥 Friends</h2>';
  if (!account.user) return h + signInHTML('add friends');
  h += '<p class="fr-soft">Friends can invite each other to play, and start games like 🌻 Word Garden together.</p>';
  if (v.msg) h += `<p class="fr-msg${v.bad ? ' bad' : ''}">${esc(v.msg)}</p>`;
  if (v.loading) return h + '<p>⏳ Loading…</p>';
  const L = v.lists || { friends: [], incoming: [], outgoing: [] };
  if (L.incoming.length) {
    h += '<h3>🙋 Want to be your friend</h3>' + L.incoming.map((p) => `<div class="fr-row">${face(p)}<span class="fr-nm">${esc(p.name)}</span>
      <button class="fr-b go" data-fr="yes" data-id="${esc(p.id)}">✅ Yes</button><button class="fr-b no" data-fr="no" data-id="${esc(p.id)}">❌ No</button></div>`).join('');
  }
  h += `<h3>➕ Add a friend</h3><div class="fr-add"><input id="frName" maxlength="20" placeholder="Their username" autocomplete="off" autocapitalize="words" enterkeyhint="send">
    <button class="fr-b go" data-fr="ask">➕ Ask</button></div><p class="fr-soft">Type their username exactly as they sign in with it.</p>`;
  const known = new Set([...L.friends, ...L.incoming, ...L.outgoing].map((p) => p.id));
  const met = (v.met || []).filter((p) => !known.has(p.id));
  if (met.length) {
    h += '<h3>🎮 People you played with</h3>' + met.map((p) => `<div class="fr-row">${face(p)}<span class="fr-nm">${esc(p.name)}</span>
      <button class="fr-b go" data-fr="add" data-id="${esc(p.id)}">➕ Add</button></div>`).join('');
  }
  h += `<h3>⭐ Your friends${L.friends.length ? ` (${L.friends.length})` : ''}</h3>`;
  if (v.gifts && L.friends.length) h += `<p class="fr-soft">🎁 Send each friend ${v.gifts.n} Bricks a day! It doesn’t cost you any.${v.gifts.played ? '' : ' <b>Finish any game today first.</b>'}</p>`;
  h += L.friends.length ? L.friends.map((p) => `<div class="fr-row">${face(p)}<a class="fr-nm" href="${esc(profileUrl(p.id))}">${esc(p.name)}${v.rv?.ready && rivalShort(v.rv.get(p.id), p.name) ? `<small class="fr-rec">📬 Challenges: ${esc(rivalShort(v.rv.get(p.id), p.name))}</small>` : ''}</a>
      ${v.confirm === p.id || !v.gifts ? '' : v.gifts.sent.includes(p.id) ? '<span class="fr-soft">✅ Sent</span>' : `<button class="fr-b go" data-fr="gift" data-id="${esc(p.id)}" aria-label="Send ${esc(p.name)} ${v.gifts.n} Bricks"${v.busy ? ' disabled' : ''}>🎁 ${v.gifts.n}</button>`}
      ${v.confirm === p.id ? '' : `<a class="fr-b fr-who" href="${esc(profileUrl(p.id))}" aria-label="${esc(p.name)}’s profile">👤</a>`}
      ${v.confirm === p.id ? `<button class="fr-b red" data-fr="remove" data-id="${esc(p.id)}">🗑️ Remove</button><button class="fr-b no" data-fr="keep">↩️ Keep</button>`
        : `<button class="fr-b no" data-fr="askRemove" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">🗑️</button>`}</div>`).join('')
    : '<p class="fr-soft">No friends yet. Ask someone above!</p>';
  if (L.outgoing.length) {
    h += '<h3>⏳ Waiting for them to say yes</h3>' + L.outgoing.map((p) => `<div class="fr-row">${face(p)}<span class="fr-nm">${esc(p.name)}</span>
      <button class="fr-b no" data-fr="cancel" data-id="${esc(p.id)}">✖ Cancel</button></div>`).join('');
  }
  return h + pushHTML(v);
}
// 👥 The other players from a game that just ended, to ask to be friends.
function gameHTML(v) {
  let h = '<h2>👥 Add friends from this game</h2>';
  if (!account.user) return h + signInHTML('add friends');
  h += '<p class="fr-soft">Friends can invite each other to play, and start games like 🌻 Word Garden together.</p>';
  if (v.msg) h += `<p class="fr-msg${v.bad ? ' bad' : ''}">${esc(v.msg)}</p>`;
  if (v.loading) return h + '<p>⏳ Loading…</p>';
  const L = v.lists || { friends: [], incoming: [], outgoing: [] }, has = (k, id) => L[k].some((p) => p.id === id);
  h += v.people.map((p) => {
    const btn = has('friends', p.id) ? '<span style="font-weight:800">✅ Friends</span>'
      : has('outgoing', p.id) ? '<span class="fr-soft">⏳ Asked</span>'
        : has('incoming', p.id) ? `<button class="fr-b go" data-fr="yes" data-id="${esc(p.id)}">✅ Say yes</button>`
          : `<button class="fr-b go" data-fr="add" data-id="${esc(p.id)}">➕ Add</button>`;
    return `<div class="fr-row">${face(p)}<span class="fr-nm">${esc(p.name)}</span>${btn}</div>`;
  }).join('');
  return h + '<button class="fr-b no fr-big" data-fr="toFriends">👥 All my friends</button>' + pushHTML(v);
}
function inviteHTML(v) {
  const I = v.invite;
  let h = `<h2>📨 Invite friends</h2><p>${I.what ? esc(I.what) : `Ask friends or a group to join this ${esc(I.label || 'game')} room (code <b>${esc(I.code)}</b>).`}</p>`;
  if (!account.user) return h + signInHTML('invite friends');
  if (v.msg) h += `<p class="fr-msg${v.bad ? ' bad' : ''}">${esc(v.msg)}</p>`;
  if (v.loading) return h + '<p>⏳ Loading…</p>';
  const F = v.lists?.friends || [], G = v.groups || [];
  if (G.length) {
    h += `<h3>🏘️ Invite a group</h3><p class="fr-soft">${esc(I.groupNote || 'Everyone in the group gets a 🔔 notification (if they turned them on) and your invite on the home page.')}</p>`;
    h += G.map((g) => {
      const sent = v.sentGroups?.has(g.id);
      return `<div class="fr-row"><span style="font-size:30px;width:44px;text-align:center">${esc(g.emoji || '👥')}</span><span class="fr-nm">${esc(g.name)}<br><small class="fr-soft">${g.count - 1} other${g.count === 2 ? '' : 's'}</small></span>
        <button class="fr-b go" data-fr="group" data-id="${esc(g.id)}" ${sent || v.busy ? 'disabled' : ''}>${sent ? '✅ Invited' : '📨 Invite all'}</button></div>`;
    }).join('');
    if (F.length) h += '<h3>👥 Or pick friends</h3>';
  } else if (I.through) h += `<p class="fr-soft">🏘️ To invite a whole group (a class, a team at work, the family), <a href="${esc(groupsUrl)}">make a group</a> first.</p>`;
  if (!F.length) return h + (G.length ? '<p class="fr-soft">Want to pick people one by one? Add them as friends.</p>' : '<p>You don’t have any friends on James Games yet. Add some, then invite them!</p>') + '<button class="fr-b go fr-big" data-fr="toFriends">👥 Add friends</button>';
  h += '<p class="fr-soft">Tap the friends to invite. They get a 🔔 notification (if they turned them on) and see your invite on the home page.</p>';
  h += F.map((p) => {
    const on = v.pick.has(p.id), sent = v.sent?.has(p.id);
    return `<button class="fr-row${on ? ' on' : ''}" style="width:100%;border:0;font:inherit;cursor:pointer;text-align:left" data-fr="pick" data-id="${esc(p.id)}" ${sent ? 'disabled' : ''}>
      ${face(p)}<span class="fr-nm">${esc(p.name)}</span><span style="font-size:24px">${sent ? '✅' : on ? '☑️' : '⬜'}</span></button>`;
  }).join('');
  h += `<button class="fr-b go fr-big" data-fr="send" ${v.pick.size && !v.busy ? '' : 'disabled'}>📨 Invite${v.pick.size ? ` ${v.pick.size}` : ''}</button>`;
  return h + '<button class="fr-b no fr-big" data-fr="toFriends">👥 Friends</button>';
}
async function act(fn, ok) {
  const v = view;
  v.busy = true; draw();
  try { const m = await fn(); v.msg = m || ok || ''; v.bad = false; } catch (e) { v.msg = e.message; v.bad = true; }
  v.busy = false;
  if (view === v) await load();
  if (view === v && v.bad) box.scrollTop = 0;   // the message is at the top
}
function onTap(a, id) {
  const v = view; if (!v && a !== 'close') return;
  const nameOf = (x) => [...(v.lists?.friends || []), ...(v.lists?.incoming || []), ...(v.lists?.outgoing || []), ...(v.met || []), ...(v.people || [])].find((p) => p.id === x)?.name || '';
  const said = (r) => ({ asked: `Asked ${r.name}! They’ll see it next time they open James Games.`, friends: `🎉 You and ${r.name} are friends now!`,
    already: `You and ${r.name} are already friends.`, waiting: `You already asked ${r.name}. Waiting for them to say yes.` }[r.status] || '');
  switch (a) {
    case 'close': close(); return;
    case 'ask': {
      const name = (document.getElementById('frName')?.value || '').trim();
      if (!name) { v.msg = 'Type their username first.'; v.bad = true; draw(); return; }
      act(async () => said(await askFriend({ name })));
      return;
    }
    case 'add': act(async () => said(await askFriend({ id }))); return;
    case 'yes': act(() => answerFriend(id, true), `🎉 You and ${nameOf(id)} are friends now!`); return;
    case 'no': act(() => answerFriend(id, false), ''); return;
    case 'cancel': act(() => removeFriend(id), ''); return;
    case 'gift': act(async () => { await sendGift(id); dispatchEvent(new Event('jg-gift')); return `🎁 Sent ${v.gifts.n} Bricks to ${nameOf(id)}! They have a day to collect them.`; }); return;
    case 'askRemove': v.confirm = id; draw(); return;
    case 'keep': v.confirm = null; draw(); return;
    case 'remove': v.confirm = null; act(() => removeFriend(id), `${nameOf(id)} isn’t on your friends list any more.`); return;
    case 'push':
      notifications.enable('invite').then((s) => { v.push = s; v.msg = s === 'on' ? '🔔 Done! You’ll get a buzz when friends invite you.' : ''; v.bad = false; draw(); },
        (e) => { v.msg = e.message; v.bad = true; draw(); });
      return;
    case 'toFriends': { const inv = v.invite, ppl = v.people; openFriends(inv ? () => openInvite(inv) : ppl ? () => openAddFromGame(ppl) : null); return; }
    case 'pick': if (v.pick.has(id)) v.pick.delete(id); else v.pick.add(id); v.msg = ''; draw(); return;
    case 'group': {
      const g = (v.groups || []).find((x) => x.id === id);
      act(async () => {
        const r = v.invite.through ? await v.invite.through.group(id) : await sendGroupInvite(id, v.invite);
        v.sentGroups = new Set([...(v.sentGroups || []), id]);
        const n = r.ids?.length || 0;
        const more = `${r.skipped ? ' (Some were already invited a moment ago.)' : ''}${r.already ? ` (${r.already} ${r.already === 1 ? 'is' : 'are'} already in.)` : ''}`;
        return n ? `📨 Invited ${n} ${n === 1 ? 'person' : 'people'} from ${g?.emoji || ''} ${g?.name || 'the group'}!${more}` : r.already && !r.skipped ? 'Everyone in that group is already in.' : `They were already invited a moment ago.${r.already ? more : ''}`;
      });
      return;
    }
    case 'send': {
      const to = [...v.pick];
      act(async () => {
        const r = v.invite.through ? await v.invite.through.friends(to) : await sendInvites(to, v.invite);
        v.sent = new Set([...(v.sent || []), ...to]); v.pick = new Set();
        const names = to.map(nameOf).filter(Boolean);
        return r.ids?.length ? `📨 Invited ${nameList(names)}!${r.skipped ? ' (Some were already invited a moment ago.)' : ''}` : r.already ? 'They’re already in.' : 'They were already invited a moment ago.';
      });
    }
  }
}

// 👥 The friends list: add, answer requests, remove. (Home page, and anywhere else.) whenClosed: called when it closes.
export async function openFriends(whenClosed = null) {
  setup();
  onClosed = typeof whenClosed === 'function' ? whenClosed : null;
  await verify().catch(() => {});
  view = { kind: 'friends', loading: !!account.user, pick: new Set() };
  ov.hidden = false; draw();
  if (account.user) load();
}
// 📨 Invite friends to this room. code: the room code; game and label default to this page's game.
// A game whose invites aren't to a room can send them itself (💡 Brain Wager's group challenges): through: { group(id),
// friends(ids) }, each → { ids, skipped, already }, with what (the line at the top) and groupNote (the line under 🏘️).
export const pushInvites = (ids) => { for (let i = 0; i < (ids?.length || 0); i += 20) sb.functions.invoke('jg-push', { body: { action: 'invite', ids: ids.slice(i, i + 20) } }).catch(() => {}); };
const groupsUrl = new URL('../../groups/', import.meta.url).href;
export async function openInvite({ code, game = thisGame(), label = '', through = null, what = '', groupNote = '' } = {}) {
  setup();
  onClosed = null;
  await verify().catch(() => {});
  view = { kind: 'invite', loading: !!account.user, pick: new Set(), invite: { code: String(code || '').toUpperCase(), game, label: label || GAME_LABELS[game] || '', through, what, groupNote } };
  ov.hidden = false; draw();
  if (account.user) load();
}
// 👥 Ask the other players from a game to be friends. people: [{ id, name }] (lobbyhelp.js friendButton).
export async function openAddFromGame(people = []) {
  setup();
  onClosed = null;
  await verify().catch(() => {});
  view = { kind: 'game', loading: !!account.user, pick: new Set(), people: (people || []).filter((p) => p && p.id && p.id !== account.user?.id) };
  ov.hidden = false; draw();
  if (account.user) load();
}
