// TEST ONLY (removed before merging): a pretend Supabase for checking the groups/ and night/ pages in a browser.
(function () {
  const ME = '00000000-0000-4000-8000-00000000000a';
  const P = { [ME]: 'Ann', b: 'Bob', c: 'Cy', d: 'Di', e: 'Eli' };
  const id = (k) => (k.length > 1 ? k : `00000000-0000-4000-8000-00000000000${k}`);
  Object.keys(P).forEach((k) => { if (k.length === 1) { P[id(k)] = P[k]; delete P[k]; } });
  const now = Date.now();
  const fresh = () => ({
    groups: [
      { id: 'g1', name: 'Work team', emoji: '🏢', owner: ME, code: 'WORK2345', members: [[ME, 'member'], [id('b'), 'member'], [id('d'), 'member'], [id('e'), 'invited']] },
      { id: 'g2', name: 'Cousins', emoji: '👨‍👩‍👧‍👦', owner: id('c'), code: 'FAMI2345', members: [[id('c'), 'member'], [ME, 'invited', id('c')]] },
    ],
    nights: [
      { id: 'n1', host: ME, group: 'g1', game: 'yaniv', label: '🃏 Yaniv', startsAt: new Date(now + 2 * 864e5).toISOString(), tz: 'America/Chicago', note: 'Bring snacks! 🍿', code: 'K7QX3', room: null, openedAt: null, cancelled: false,
        people: { [ME]: 'yes', [id('b')]: 'yes', [id('d')]: null } },
      { id: 'n2', host: id('b'), group: null, game: 'mind-match', label: '🧠 Mind Match', startsAt: new Date(now + 8 * 60000).toISOString(), tz: 'America/New_York', note: '', code: 'M3PZ8', room: 'M3PZ8', openedAt: new Date(now - 60000).toISOString(), cancelled: false,
        people: { [id('b')]: 'yes', [ME]: null, [id('c')]: 'no' } },
      { id: 'n3', host: ME, group: 'g1', game: 'yaniv', label: '🃏 Yaniv', startsAt: new Date(now + 30 * 60000).toISOString(), tz: 'America/Chicago', note: '', code: 'JGNT5', room: null, openedAt: null, cancelled: false,
        people: { [ME]: 'yes', [id('b')]: null } },
    ],
    friends: [id('b'), id('c'), id('e')],
  });
  const load = () => { try { return JSON.parse(localStorage.getItem('mock.db')) || fresh(); } catch (e) { return fresh(); } };
  let db = load();
  const save = () => localStorage.setItem('mock.db', JSON.stringify(db));
  if (new URLSearchParams(location.search).has('reset')) { db = fresh(); save(); }
  if (!localStorage.getItem('pinochle.account') && !new URLSearchParams(location.search).has('guest')) localStorage.setItem('pinochle.account', JSON.stringify({ id: ME, name: 'Ann' }));
  if (new URLSearchParams(location.search).has('guest')) localStorage.removeItem('pinochle.account');
  const me = () => { try { return JSON.parse(localStorage.getItem('pinochle.account'))?.id || null; } catch (e) { return null; } };
  const person = (pid) => ({ id: pid, name: P[pid] || '?', avatar: null });
  const err = (m) => ({ data: null, error: { message: m } });
  const inGroup = (g, pid) => g.members.some(([p, s]) => p === pid && s === 'member');
  const invited = (n, pid) => !!pid && (n.host === pid || pid in n.people || (n.group && inGroup(db.groups.find((g) => g.id === n.group) || { members: [] }, pid)));
  const nightJSON = (n, full) => {
    const g = db.groups.find((x) => x.id === n.group);
    const base = { id: n.id, game: n.game, label: n.label, startsAt: n.startsAt, tz: n.tz, note: n.note, host: n.host, hostName: P[n.host], code: n.code, room: n.room || n.code, openedAt: n.openedAt, cancelled: n.cancelled, invited: full, isHost: n.host === me() };
    if (!full) return base;
    const ids = new Set([n.host, ...Object.keys(n.people), ...(g ? g.members.filter(([, s]) => s === 'member').map(([p]) => p) : [])]);
    return { ...base, group: n.group, groupName: g?.name || null, groupEmoji: g?.emoji || null, me: n.people[me()] ?? null,
      yes: Object.values(n.people).filter((a) => a === 'yes').length, people: [...ids].map((p) => ({ ...person(p), answer: n.people[p] ?? null })) };
  };
  const R = {
    jg_groups_mine: () => db.groups.filter((g) => g.members.some(([p]) => p === me())).map((g) => {
      const mine = g.members.find(([p]) => p === me());
      return { id: g.id, name: g.name, emoji: g.emoji, owner: g.owner, ownerName: P[g.owner], isOwner: g.owner === me(), status: mine[1], addedBy: P[mine[2]] || null,
        code: mine[1] === 'member' ? g.code : null, count: g.members.filter(([, s]) => s === 'member').length,
        members: mine[1] === 'member' ? g.members.map(([p, s]) => ({ ...person(p), status: s })) : [] };
    }).sort((a, b) => a.status.localeCompare(b.status) || a.name.localeCompare(b.name)),
    jg_group_create: ({ p_name, p_emoji }) => { const g = { id: 'g' + Date.now(), name: p_name, emoji: p_emoji, owner: me(), code: 'NEW' + Math.floor(Math.random() * 1e5), members: [[me(), 'member']] }; db.groups.push(g); return { id: g.id, code: g.code }; },
    jg_group_peek: ({ p_code }) => { const g = db.groups.find((x) => x.code === p_code); return g ? { id: g.id, name: g.name, emoji: g.emoji, ownerName: P[g.owner], count: g.members.filter(([, s]) => s === 'member').length, status: g.members.find(([p]) => p === me())?.[1] || null } : null; },
    jg_group_join: ({ p_code }) => { const g = db.groups.find((x) => x.code === p_code); if (!g) throw new Error('That group link doesn’t work any more. Ask for a new one.'); g.members = g.members.filter(([p]) => p !== me()); g.members.push([me(), 'member']); return { id: g.id, name: g.name }; },
    jg_group_invite: ({ p_group, p_ids }) => { const g = db.groups.find((x) => x.id === p_group); p_ids.forEach((p) => g.members.push([p, 'invited', me()])); return { ids: p_ids, skipped: 0 }; },
    jg_group_answer: ({ p_group, p_yes }) => { const g = db.groups.find((x) => x.id === p_group); const m = g.members.find(([p]) => p === me()); if (p_yes) m[1] = 'member'; else g.members = g.members.filter((x) => x !== m); },
    jg_group_leave: ({ p_group }) => { const g = db.groups.find((x) => x.id === p_group); g.members = g.members.filter(([p]) => p !== me()); if (g.owner === me()) { if (g.members[0]) g.owner = g.members[0][0]; else db.groups = db.groups.filter((x) => x !== g); } },
    jg_group_remove: ({ p_group, p_id }) => { const g = db.groups.find((x) => x.id === p_group); g.members = g.members.filter(([p]) => p !== p_id); },
    jg_group_update: ({ p_group, p_name, p_emoji }) => Object.assign(db.groups.find((x) => x.id === p_group), { name: p_name, emoji: p_emoji }) && null,
    jg_group_new_link: ({ p_group }) => (db.groups.find((x) => x.id === p_group).code = 'LINK' + Math.floor(Math.random() * 1e4)),
    jg_group_delete: ({ p_group }) => { db.groups = db.groups.filter((x) => x.id !== p_group); },
    jg_group_board: ({ p_group, p_fn }) => { const g = db.groups.find((x) => x.id === p_group); return p_fn === 'yaniv_leaderboard' || p_fn === 'casino_leaderboard' ? g.members.filter(([, s]) => s === 'member').map(([p], i) => ({ ...person(p), games: 5 + i, wins: 3 - i, winPct: Math.round(100 * (3 - i) / (5 + i)) })) : []; },
    jg_friends_list: () => ({ friends: db.friends.map(person), incoming: [], outgoing: [] }),
    jg_people: ({ p_ids }) => p_ids.map(person),
    jg_nights_mine: () => db.nights.filter((n) => invited(n, me()) && Date.parse(n.startsAt) > Date.now() - 4 * 3600e3).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((n) => { const j = nightJSON(n, true); delete j.people; return j; }),
    jg_night_get: ({ p_id }) => { const n = db.nights.find((x) => x.id === p_id); return n ? nightJSON(n, invited(n, me())) : null; },
    jg_night_create: (a) => { const n = { id: 'n' + Date.now(), host: me(), group: a.p_group, game: a.p_game, label: a.p_label, startsAt: a.p_starts, tz: a.p_tz, note: a.p_note, code: 'Q4WZ7', room: null, openedAt: null, cancelled: false, people: { [me()]: 'yes' } };
      (a.p_friends || []).forEach((f) => { n.people[f] = null; }); db.nights.push(n); return { id: n.id, code: n.code }; },
    jg_night_answer: ({ p_id, p_answer }) => { db.nights.find((x) => x.id === p_id).people[me()] = p_answer; },
    jg_night_cancel: ({ p_id }) => { db.nights.find((x) => x.id === p_id).cancelled = true; },
    jg_night_move: ({ p_id, p_starts }) => { Object.assign(db.nights.find((x) => x.id === p_id), { startsAt: p_starts, room: null, openedAt: null }); },
    jg_night_opened: ({ p_id, p_room }) => { Object.assign(db.nights.find((x) => x.id === p_id), { room: p_room, openedAt: new Date().toISOString() }); return { notify: true }; },
  };
  const chain = (result) => { const c = { select: () => c, eq: () => c, in: () => c, order: () => c, limit: () => c, maybeSingle: () => Promise.resolve(result), single: () => Promise.resolve(result), then: (f, g) => Promise.resolve(result).then(f, g) }; return c; };
  const client = {
    rpc: async (fn, args = {}) => {
      (window.__calls = window.__calls || []).push(fn);
      if (new URLSearchParams(location.search).has('debug')) { let d = document.getElementById('dbg'); if (!d) { d = document.createElement('pre'); d.id = 'dbg'; d.style.cssText = 'position:fixed;right:0;top:0;z-index:99999;background:#ffe;color:#000;font-size:11px;max-width:50vw;margin:0'; document.body.append(d); } d.textContent = window.__calls.join('\n'); }
      if (!R[fn]) return { data: fn.endsWith('_leaderboard') ? [] : null, error: fn.endsWith('_leaderboard') || fn === 'jg_trophies' ? null : null };
      if (!me() && fn !== 'jg_night_get') return err('Sign in first.');
      try { const data = R[fn](args); save(); return { data: data === undefined ? null : data, error: null }; } catch (e) { return err(e.message); }
    },
    from: () => chain({ data: me() ? person(me()) : null, error: null }),
    auth: { getSession: async () => ({ data: { session: me() ? { user: { id: me() } } : null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    functions: { invoke: async (n, o) => { console.log('invoke', n, JSON.stringify(o?.body)); return { data: { sent: 0 }, error: null }; } },
    channel: () => { const ch = { on: () => ch, subscribe: () => ch, unsubscribe: () => {} }; return ch; },
    removeChannel: () => {},
  };
  window.supabase = { createClient: () => client };
}());
// show errors on the page (test only)
(function () {
  const show = (t) => { const d = document.createElement('pre'); d.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999;background:#fee;color:#900;font-size:12px;max-height:40vh;overflow:auto;margin:0;white-space:pre-wrap;width:100%'; d.textContent = t; (document.body || document.documentElement).append(d); };
  addEventListener('error', (e) => show('ERR ' + e.message + ' ' + (e.filename || '') + ':' + e.lineno));
  addEventListener('unhandledrejection', (e) => show('REJ ' + (e.reason?.stack || e.reason)));
}());
