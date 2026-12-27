-- James Games: 👥 groups, like "Work team" or "Family". Shared by every game.
-- A group has a name, an emoji, an owner and members. People join with the group's invite link (groups/?join=<code>),
-- or a member adds one of their 👥 friends, who then says yes or no. Members see each other's standings in the group
-- (the Leaderboard's group view, jg_group_board below) and can plan 📅 game nights for the group (game_nights.sql).
-- The normal friends-only rules (jg_can_see) don't change: the group view only shows the group's own members.
-- The shared code is pinochle/js/groups.js; the page is groups/.
--
-- Needs pinochle/supabase/pinochle.sql and stats/supabase/friends.sql (jg_is_friend).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.jg_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  emoji text not null default '👥' check (char_length(emoji) between 1 and 16),
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),   -- the invite link's code
  created_at timestamptz not null default now()
);
create index if not exists jg_groups_owner on public.jg_groups (owner);
alter table public.jg_groups enable row level security;   -- no policies: only the functions below
revoke all on public.jg_groups from anon, authenticated;

create table if not exists public.jg_group_members (
  group_id uuid not null references public.jg_groups (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  status text not null default 'member' check (status in ('member', 'invited')),   -- invited: a member added them, waiting for their yes
  added_by uuid references public.pinochle_players (id) on delete set null,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  notified_at timestamptz,                                                         -- when jg-push told them they were added
  primary key (group_id, player_id)
);
create index if not exists jg_group_members_player on public.jg_group_members (player_id);
alter table public.jg_group_members enable row level security;
revoke all on public.jg_group_members from anon, authenticated;

create or replace function public.jg_group_new_code_text()
returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 8);
$$;

create or replace function public.jg_in_group(g uuid, p uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jg_group_members where group_id = g and player_id = p and status = 'member');
$$;

-- Make a group. Returns { id, code }. Up to 20 groups each.
create or replace function public.jg_group_create(p_name text, p_emoji text default '👥')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  nm text := btrim(coalesce(p_name, ''));
  em text := coalesce(nullif(btrim(coalesce(p_emoji, '')), ''), '👥');
  gid uuid; c text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then raise exception 'Give the group a name (up to 40 letters).'; end if;
  if char_length(em) > 16 then em := '👥'; end if;
  if (select count(*) from jg_groups where owner = me) >= 20 then raise exception 'You can make up to 20 groups.'; end if;
  loop
    c := jg_group_new_code_text();
    exit when not exists (select 1 from jg_groups where code = c);
  end loop;
  insert into jg_groups (name, emoji, owner, code) values (nm, em, me, c) returning id into gid;
  insert into jg_group_members (group_id, player_id, status, added_by, joined_at) values (gid, me, 'member', me, now());
  return jsonb_build_object('id', gid, 'code', c);
end;
$$;

-- My groups and the groups I've been added to:
-- [{ id, name, emoji, owner, ownerName, isOwner, status, code, count, members: [{ id, name, avatar, status }] }], by name.
-- For a group I was only added to (status 'invited'), no code and no member list, just the count and who added me.
create or replace function public.jg_groups_mine()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x ->> 'status', lower(x ->> 'name')), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', g.id, 'name', g.name, 'emoji', g.emoji, 'owner', g.owner, 'ownerName', o.name, 'isOwner', g.owner = auth.uid(),
      'status', m.status, 'addedBy', ab.name,
      'code', case when m.status = 'member' then g.code end,
      'count', (select count(*) from jg_group_members c where c.group_id = g.id and c.status = 'member'),
      'members', case when m.status = 'member' then (
        select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar, 'status', mm.status)
          order by mm.status, lower(p.name)), '[]'::jsonb)
        from jg_group_members mm join pinochle_players p on p.id = mm.player_id where mm.group_id = g.id) else '[]'::jsonb end
    ) as x
    from jg_group_members m
    join jg_groups g on g.id = m.group_id
    join pinochle_players o on o.id = g.owner
    left join pinochle_players ab on ab.id = m.added_by
    where m.player_id = auth.uid()
  ) s;
$$;

-- What an invite link leads to, before joining: { id, name, emoji, ownerName, count, status } (status: mine, or null).
create or replace function public.jg_group_peek(p_code text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'emoji', g.emoji, 'ownerName', o.name,
    'count', (select count(*) from jg_group_members c where c.group_id = g.id and c.status = 'member'),
    'status', (select status from jg_group_members m where m.group_id = g.id and m.player_id = auth.uid()))
  from jg_groups g join pinochle_players o on o.id = g.owner
  where g.code = upper(btrim(coalesce(p_code, '')));
$$;

-- Join with an invite link's code. Returns { id, name }. Up to 100 members in a group.
create or replace function public.jg_group_join(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); g jg_groups;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into g from jg_groups where code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then raise exception 'That group link doesn’t work any more. Ask for a new one.'; end if;
  if not jg_in_group(g.id, me) and (select count(*) from jg_group_members where group_id = g.id and status = 'member') >= 100 then
    raise exception 'That group is full (100 people).';
  end if;
  insert into jg_group_members (group_id, player_id, status, joined_at) values (g.id, me, 'member', now())
    on conflict (group_id, player_id) do update set status = 'member', joined_at = coalesce(jg_group_members.joined_at, now());
  return jsonb_build_object('id', g.id, 'name', g.name);
end;
$$;

-- Add some of my 👥 friends to a group I'm in. They're asked first (status 'invited'). Returns { ids, skipped }.
create or replace function public.jg_group_invite(p_group uuid, p_ids uuid[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); who uuid; ids uuid[] := '{}'; skipped int := 0;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not jg_in_group(p_group, me) then raise exception 'You aren’t in that group.'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Pick someone to add.'; end if;
  if array_length(p_ids, 1) > 30 then raise exception 'You can add up to 30 people at once.'; end if;
  if (select count(*) from jg_group_members where group_id = p_group) + array_length(p_ids, 1) > 130 then
    raise exception 'That group is full.';
  end if;
  foreach who in array p_ids loop
    if who = me or not jg_is_friend(me, who) or exists (select 1 from jg_group_members where group_id = p_group and player_id = who) then
      skipped := skipped + 1; continue;
    end if;
    insert into jg_group_members (group_id, player_id, status, added_by) values (p_group, who, 'invited', me);
    ids := ids || who;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids), 'skipped', skipped);
end;
$$;

-- Say yes or no to being added to a group.
create or replace function public.jg_group_answer(p_group uuid, p_yes boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_yes then
    update jg_group_members set status = 'member', joined_at = now() where group_id = p_group and player_id = auth.uid() and status = 'invited';
  else
    delete from jg_group_members where group_id = p_group and player_id = auth.uid() and status = 'invited';
  end if;
end;
$$;

-- Leave a group. When the owner leaves, the member who joined first after them takes over; an empty group is deleted.
create or replace function public.jg_group_leave(p_group uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); nxt uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  delete from jg_group_members where group_id = p_group and player_id = me;
  if exists (select 1 from jg_groups where id = p_group and owner = me) then
    select player_id into nxt from jg_group_members where group_id = p_group and status = 'member' order by joined_at nulls last, created_at limit 1;
    if nxt is null then delete from jg_groups where id = p_group;
    else update jg_groups set owner = nxt where id = p_group;
    end if;
  end if;
end;
$$;

-- The owner takes someone out of the group (or takes back an add that wasn't answered yet).
create or replace function public.jg_group_remove(p_group uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_groups where id = p_group and owner = auth.uid()) then raise exception 'Only the group’s owner can do that.'; end if;
  if p_id = auth.uid() then raise exception 'Use Leave to leave the group.'; end if;
  delete from jg_group_members where group_id = p_group and player_id = p_id;
end;
$$;

-- The owner renames the group or changes its emoji.
create or replace function public.jg_group_update(p_group uuid, p_name text, p_emoji text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  nm text := btrim(coalesce(p_name, '')); em text := coalesce(nullif(btrim(coalesce(p_emoji, '')), ''), '👥');
begin
  if not exists (select 1 from jg_groups where id = p_group and owner = auth.uid()) then raise exception 'Only the group’s owner can do that.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then raise exception 'Give the group a name (up to 40 letters).'; end if;
  if char_length(em) > 16 then em := '👥'; end if;
  update jg_groups set name = nm, emoji = em where id = p_group;
end;
$$;

-- The owner makes a new invite link (the old one stops working). Returns the new code.
create or replace function public.jg_group_new_link(p_group uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not exists (select 1 from jg_groups where id = p_group and owner = auth.uid()) then raise exception 'Only the group’s owner can do that.'; end if;
  loop
    c := jg_group_new_code_text();
    exit when not exists (select 1 from jg_groups where code = c);
  end loop;
  update jg_groups set code = c where id = p_group;
  return c;
end;
$$;

-- The owner deletes the group.
create or replace function public.jg_group_delete(p_group uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_groups where id = p_group and owner = auth.uid()) then raise exception 'Only the group’s owner can do that.'; end if;
  delete from jg_groups where id = p_group;
end;
$$;

-- 🏆 A game's standings for one group: the rows of that game's <game>_leaderboard_all() for the group's members.
-- p_fn: the game's public leaderboard function, as in GAMES in stats/index.html (e.g. 'yaniv_leaderboard').
-- Only members of the group can see it. Returns [] for a game that has no *_leaderboard_all().
create or replace function public.jg_group_board(p_group uuid, p_fn text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not jg_in_group(p_group, auth.uid()) then raise exception 'You aren’t in that group.'; end if;
  if coalesce(p_fn, '') !~ '^[a-z][a-z0-9_]{0,60}_leaderboard$' or to_regprocedure('public.' || p_fn || '_all()') is null then
    return '[]'::jsonb;
  end if;
  execute format('select coalesce(jsonb_agg(x order by n), ''[]''::jsonb) from jsonb_array_elements(public.%I()) with ordinality as t(x, n)
    where (x ->> ''id'')::uuid in (select player_id from jg_group_members where group_id = $1 and status = ''member'')', p_fn || '_all')
    into res using p_group;
  return res;
end;
$$;

-- For the notification sender (supabase/functions/jg-push, service role): the people in a group.
create or replace function public.jg_group_member_ids(p_group uuid)
returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(player_id), '{}') from jg_group_members where group_id = p_group and status = 'member';
$$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.jg_group_new_code_text() from public, anon, authenticated;
revoke all on function public.jg_in_group(uuid, uuid) from public, anon, authenticated;
revoke all on function public.jg_group_member_ids(uuid) from public, anon, authenticated;
revoke all on function public.jg_group_create(text, text) from public, anon;
revoke all on function public.jg_groups_mine() from public, anon;
revoke all on function public.jg_group_peek(text) from public, anon;
revoke all on function public.jg_group_join(text) from public, anon;
revoke all on function public.jg_group_invite(uuid, uuid[]) from public, anon;
revoke all on function public.jg_group_answer(uuid, boolean) from public, anon;
revoke all on function public.jg_group_leave(uuid) from public, anon;
revoke all on function public.jg_group_remove(uuid, uuid) from public, anon;
revoke all on function public.jg_group_update(uuid, text, text) from public, anon;
revoke all on function public.jg_group_new_link(uuid) from public, anon;
revoke all on function public.jg_group_delete(uuid) from public, anon;
revoke all on function public.jg_group_board(uuid, text) from public, anon;
grant execute on function public.jg_group_create(text, text) to authenticated;
grant execute on function public.jg_groups_mine() to authenticated;
grant execute on function public.jg_group_peek(text) to authenticated;
grant execute on function public.jg_group_join(text) to authenticated;
grant execute on function public.jg_group_invite(uuid, uuid[]) to authenticated;
grant execute on function public.jg_group_answer(uuid, boolean) to authenticated;
grant execute on function public.jg_group_leave(uuid) to authenticated;
grant execute on function public.jg_group_remove(uuid, uuid) to authenticated;
grant execute on function public.jg_group_update(uuid, text, text) to authenticated;
grant execute on function public.jg_group_new_link(uuid) to authenticated;
grant execute on function public.jg_group_delete(uuid) to authenticated;
grant execute on function public.jg_group_board(uuid, text) to authenticated;

-- The notification sender (supabase/functions/jg-push) tells people they were added to a group, with the service role key.
grant select, update on public.jg_groups to service_role;
grant select, update on public.jg_group_members to service_role;
grant execute on function public.jg_group_member_ids(uuid) to service_role;
grant select on public.pinochle_players to service_role;

-- 📨 Invite a whole 👥 group to a room (the 🏘️ Groups part of 📨 Invite friends in every waiting room). Only members of
-- the group may, and everyone else who is a member gets an invite (friends or not); up to 50 members, 120 invites an
-- hour, the same person not twice for the same room in 2 minutes. Returns { ids, skipped }; the site then asks jg-push
-- ('invite') to notify, 20 ids at a time. Needs jg_invites from friends.sql.
create or replace function public.jg_invite_group(p_group uuid, p_game text, p_label text, p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who uuid; ids uuid[] := '{}'; skipped int := 0; new_id uuid; them uuid[];
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not jg_in_group(p_group, me) then raise exception 'You aren’t in that group.'; end if;
  if p_game !~ '^[a-z0-9-]{1,40}$' or upper(coalesce(p_code, '')) !~ '^[A-Z0-9]{4,8}$' then raise exception 'That room can’t be shared.'; end if;
  select coalesce(array_agg(player_id), '{}') into them from jg_group_members where group_id = p_group and status = 'member' and player_id <> me;
  if coalesce(array_length(them, 1), 0) = 0 then raise exception 'Nobody else is in that group yet.'; end if;
  if array_length(them, 1) > 50 then raise exception 'That group is too big to invite all at once.'; end if;
  if (select count(*) from jg_invites where from_id = me and created_at > now() - interval '1 hour') + array_length(them, 1) > 120 then
    raise exception 'That’s a lot of invites. Try again in a little while.';
  end if;
  foreach who in array them loop
    if exists (select 1 from jg_invites where from_id = me and to_id = who and game = p_game and code = upper(p_code) and created_at > now() - interval '2 minutes') then
      skipped := skipped + 1; continue;
    end if;
    insert into jg_invites (from_id, to_id, game, label, code) values (me, who, p_game, left(coalesce(p_label, ''), 60), upper(p_code)) returning id into new_id;
    ids := ids || new_id;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids), 'skipped', skipped);
end;
$$;
revoke all on function public.jg_invite_group(uuid, text, text, text) from public, anon;
grant execute on function public.jg_invite_group(uuid, text, text, text) to authenticated;
