-- James Games: 👥 friends and 📨 game invites, shared by every game.
-- Friends: ask someone by their exact username (or tap ➕ on someone you played with); they say yes or no.
-- Only friends can invite each other to a game, and starting a take-your-time game (Word Garden) picks from friends.
-- Invites: from any online game's waiting room, invite friends to join the room; they get a 🔔 notification through
-- supabase/functions/jg-push (if they turned notifications on) and an "📨 Invites" box at the top of the home page.
-- Accounts are no longer listed to everyone: pinochle_players can only be read one row at a time (your own), and
-- jg_people() gives the name and avatar of the accounts a game already shows you (by id, never the whole list).
-- The shared code is pinochle/js/friends.js.
--
-- Needs pinochle/supabase/pinochle.sql and stats/supabase/async_games.sql (for jg_push_subs).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- ---------------------------------------------------------------- nobody can list every account any more
drop policy if exists pinochle_read on public.pinochle_players;
create policy pinochle_read on public.pinochle_players for select using (id = auth.uid());

-- Names and avatars for accounts a game already shows you (players at your table, your friends).
create or replace function public.jg_people(p_ids uuid[])
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'avatar', avatar)), '[]'::jsonb)
  from pinochle_players where id = any ((coalesce(p_ids, '{}'))[1:300]);
$$;

-- ---------------------------------------------------------------- friends
create table if not exists public.jg_friends (
  a uuid not null references public.pinochle_players (id) on delete cascade,   -- who asked
  b uuid not null references public.pinochle_players (id) on delete cascade,   -- who was asked
  status text not null default 'asked' check (status in ('asked', 'friends')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  notified_at timestamptz,                                                     -- when jg-push told b about the request
  primary key (a, b),
  check (a <> b)
);
create index if not exists jg_friends_b on public.jg_friends (b);
alter table public.jg_friends enable row level security;   -- no policies: only the functions below
revoke all on public.jg_friends from anon, authenticated;

create or replace function public.jg_is_friend(x uuid, y uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jg_friends where status = 'friends' and ((a = x and b = y) or (a = y and b = x)));
$$;

-- Ask to be friends, by exact username (p_name) or account id (p_id, from a game you played together).
-- Returns { status: 'asked' | 'friends' | 'already' | 'waiting', id, name }.
create or replace function public.jg_friend_ask(p_name text default null, p_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  them uuid; nm text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_id is not null then select id, name into them, nm from pinochle_players where id = p_id;
  else select id, name into them, nm from pinochle_players where lower(name) = lower(btrim(coalesce(p_name, '')));
  end if;
  if them is null then raise exception 'Nobody has that username. Check the spelling.'; end if;
  if them = me then raise exception 'That’s you!'; end if;
  if jg_is_friend(me, them) then return jsonb_build_object('status', 'already', 'id', them, 'name', nm); end if;
  -- they already asked me: that's a yes
  if exists (select 1 from jg_friends where a = them and b = me) then
    update jg_friends set status = 'friends', answered_at = now() where a = them and b = me;
    return jsonb_build_object('status', 'friends', 'id', them, 'name', nm);
  end if;
  if exists (select 1 from jg_friends where a = me and b = them) then
    return jsonb_build_object('status', 'waiting', 'id', them, 'name', nm);
  end if;
  if (select count(*) from jg_friends where a = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That’s a lot of friend requests for one day. Try again tomorrow.';
  end if;
  insert into jg_friends (a, b) values (me, them);
  return jsonb_build_object('status', 'asked', 'id', them, 'name', nm);
end;
$$;

-- Say yes or no to someone's request.
create or replace function public.jg_friend_answer(p_id uuid, p_yes boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_yes then update jg_friends set status = 'friends', answered_at = now() where a = p_id and b = auth.uid() and status = 'asked';
  else delete from jg_friends where a = p_id and b = auth.uid() and status = 'asked';
  end if;
end;
$$;

-- Stop being friends (or take back a request).
create or replace function public.jg_friend_remove(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  delete from jg_friends where (a = auth.uid() and b = p_id) or (a = p_id and b = auth.uid());
$$;

-- { friends: [{ id, name, avatar }], incoming: […], outgoing: […] }, each sorted by name.
create or replace function public.jg_friends_list()
returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  rows as (
    select case when f.a = me.id then f.b else f.a end as other,
           case when f.status = 'friends' then 'friends' when f.a = me.id then 'outgoing' else 'incoming' end as kind
    from jg_friends f, me where f.a = me.id or f.b = me.id
  )
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar) order by lower(p.name)) from rows r join pinochle_players p on p.id = r.other where r.kind = 'friends'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar) order by lower(p.name)) from rows r join pinochle_players p on p.id = r.other where r.kind = 'incoming'), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar) order by lower(p.name)) from rows r join pinochle_players p on p.id = r.other where r.kind = 'outgoing'), '[]'::jsonb));
$$;

-- People you've played a saved game with (signed in), most games together first: [{ id, name, avatar }], up to 30.
-- Reads every game's *_game_players table (not Bingo's big rooms) and the take-your-time games.
create or replace function public.jg_played_with()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t text; q text := ''; res jsonb;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'player_id' and c.table_name like '%\_game\_players' and c.table_name <> 'bingo_game_players'
      and exists (select 1 from information_schema.columns d where d.table_schema = 'public' and d.table_name = c.table_name and d.column_name = 'game_id')
  loop
    q := q || case when q = '' then '' else ' union all ' end
      || format('select o.player_id as id from %I o join %I m on m.game_id = o.game_id and m.player_id = $1 where o.player_id is not null', t, t);
  end loop;
  if to_regclass('public.jg_async_games') is not null then
    q := q || case when q = '' then '' else ' union all ' end || 'select unnest(players) as id from jg_async_games where $1 = any (players)';
  end if;
  if q = '' then return '[]'::jsonb; end if;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', p.id, ''name'', p.name, ''avatar'', p.avatar) order by x.n desc, lower(p.name)), ''[]''::jsonb)
    from (select id, count(*) as n from (%s) u where id <> $1 group by id order by count(*) desc limit 30) x join pinochle_players p on p.id = x.id', q)
    into res using auth.uid();
  return res;
end;
$$;

-- ---------------------------------------------------------------- invites to a live game
create table if not exists public.jg_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  to_id uuid not null references public.pinochle_players (id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9-]{1,40}$'),   -- the game's folder, e.g. 'yaniv'
  label text not null default '',                           -- the game's name with its emoji
  code text not null check (code ~ '^[A-Z0-9]{4,8}$'),      -- the room code
  created_at timestamptz not null default now(),
  dismissed boolean not null default false,
  pushed_at timestamptz                                     -- when jg-push sent the notification
);
create index if not exists jg_invites_to on public.jg_invites (to_id, created_at desc);
create index if not exists jg_invites_from on public.jg_invites (from_id, created_at desc);
alter table public.jg_invites enable row level security;   -- no policies: only the functions below
revoke all on public.jg_invites from anon, authenticated;

-- Invite friends to a room. Only friends; at most 20 at once and 40 an hour; the same friend isn't invited to the
-- same room twice in 2 minutes. Returns { ids: [new invite ids], skipped: n }; the site then asks jg-push to notify.
create or replace function public.jg_invite(p_to uuid[], p_game text, p_label text, p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who uuid; ids uuid[] := '{}'; skipped int := 0; new_id uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if coalesce(array_length(p_to, 1), 0) = 0 then raise exception 'Pick someone to invite.'; end if;
  if array_length(p_to, 1) > 20 then raise exception 'You can invite up to 20 friends at once.'; end if;
  if p_game !~ '^[a-z0-9-]{1,40}$' or upper(coalesce(p_code, '')) !~ '^[A-Z0-9]{4,8}$' then raise exception 'That room can’t be shared.'; end if;
  if (select count(*) from jg_invites where from_id = me and created_at > now() - interval '1 hour') + array_length(p_to, 1) > 40 then
    raise exception 'That’s a lot of invites. Try again in a little while.';
  end if;
  foreach who in array p_to loop
    if who = me or not jg_is_friend(me, who)
       or exists (select 1 from jg_invites where from_id = me and to_id = who and game = p_game and code = upper(p_code) and created_at > now() - interval '2 minutes') then
      skipped := skipped + 1; continue;
    end if;
    insert into jg_invites (from_id, to_id, game, label, code) values (me, who, p_game, left(coalesce(p_label, ''), 60), upper(p_code)) returning id into new_id;
    ids := ids || new_id;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids), 'skipped', skipped);
end;
$$;

-- My invites from the last 3 hours that I haven't closed: [{ id, from, fromName, game, label, code, at }], newest first.
create or replace function public.jg_invites_mine()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'from', i.from_id, 'fromName', p.name, 'game', i.game, 'label', i.label,
    'code', i.code, 'at', i.created_at) order by i.created_at desc), '[]'::jsonb)
  from jg_invites i join pinochle_players p on p.id = i.from_id
  where i.to_id = auth.uid() and not i.dismissed and i.created_at > now() - interval '3 hours';
$$;

create or replace function public.jg_invite_dismiss(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  update jg_invites set dismissed = true where id = p_id and to_id = auth.uid();
$$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.jg_people(uuid[]) from public;
revoke all on function public.jg_is_friend(uuid, uuid) from public, anon, authenticated;
revoke all on function public.jg_friend_ask(text, uuid) from public, anon;
revoke all on function public.jg_friend_answer(uuid, boolean) from public, anon;
revoke all on function public.jg_friend_remove(uuid) from public, anon;
revoke all on function public.jg_friends_list() from public, anon;
revoke all on function public.jg_played_with() from public, anon;
revoke all on function public.jg_invite(uuid[], text, text, text) from public, anon;
revoke all on function public.jg_invites_mine() from public, anon;
revoke all on function public.jg_invite_dismiss(uuid) from public, anon;
grant execute on function public.jg_people(uuid[]) to anon, authenticated;
grant execute on function public.jg_friend_ask(text, uuid) to authenticated;
grant execute on function public.jg_friend_answer(uuid, boolean) to authenticated;
grant execute on function public.jg_friend_remove(uuid) to authenticated;
grant execute on function public.jg_friends_list() to authenticated;
grant execute on function public.jg_played_with() to authenticated;
grant execute on function public.jg_invite(uuid[], text, text, text) to authenticated;
grant execute on function public.jg_invites_mine() to authenticated;
grant execute on function public.jg_invite_dismiss(uuid) to authenticated;

-- The notification sender (supabase/functions/jg-push) marks invites and friend requests as sent, with the service role key.
grant select, update on public.jg_invites to service_role;
grant select, update on public.jg_friends to service_role;
grant select on public.pinochle_players to service_role;
