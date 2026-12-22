-- James Games: 📅 game nights. Pick a live online game, a day and time, and a 👥 group and/or some friends.
-- Everyone invited gets a 🔔 notification, an "📅 Game nights" row on the home page and the game night's page
-- (night/?id=<id>) with "Add to calendar" (the calendar entry holds the join link and the room code).
-- The host picks the room code when planning it, before any invite goes out: when the host opens the room, the game uses that code
-- (randomCode() in each game's net.js), and everyone gets "🎉 The room is open!" with a link straight into it.
-- About 15 minutes before, everyone gets a ⏰ reminder (supabase/functions/jg-push, action 'nights_due', run every few
-- minutes by stats/supabase/game_nights_cron.sql and also whenever someone opens the home page).
-- Anyone with the link can see who's coming and answer: signed in, the answer goes on their account (so they get the
-- reminder); without an account, they give a name (jg_night_guests).
-- The shared code is pinochle/js/groups.js; the page is night/.
--
-- Needs pinochle/supabase/pinochle.sql, stats/supabase/friends.sql and stats/supabase/groups.sql.
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.jg_game_nights (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.pinochle_players (id) on delete cascade,
  group_id uuid references public.jg_groups (id) on delete set null,
  game text not null check (game ~ '^[a-z0-9-]{1,40}$'),     -- the game's folder, e.g. 'yaniv'
  label text not null default '',                             -- the game's name with its emoji
  starts_at timestamptz not null,
  tz text not null default 'UTC' check (char_length(tz) <= 60),   -- the host's time zone, for the notification text
  note text not null default '' check (char_length(note) <= 200),
  code text not null check (code ~ '^[A-Z0-9]{5}$'),         -- the room code saved for it
  room text check (room ~ '^[A-Z0-9]{4,8}$'),                 -- the room that was actually opened (normally the same code)
  opened_at timestamptz,
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  invited_at timestamptz,      -- when jg-push sent "📅 X planned a game night"
  reminded_at timestamptz,     -- when jg-push sent the ⏰ reminder
  open_pushed_at timestamptz,  -- when jg-push sent "🎉 The room is open"
  cancel_pushed_at timestamptz -- when jg-push sent "❌ cancelled"
);
create index if not exists jg_game_nights_host on public.jg_game_nights (host);
create index if not exists jg_game_nights_group on public.jg_game_nights (group_id);
create index if not exists jg_game_nights_starts on public.jg_game_nights (starts_at) where not cancelled;
alter table public.jg_game_nights enable row level security;   -- no policies: only the functions below
revoke all on public.jg_game_nights from anon, authenticated;

-- Who was asked (friends picked, and the group's members when it was planned), and what they said.
create table if not exists public.jg_night_people (
  night_id uuid not null references public.jg_game_nights (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  answer text check (answer in ('yes', 'no')),
  answered_at timestamptz,
  primary key (night_id, player_id)
);
create index if not exists jg_night_people_player on public.jg_night_people (player_id);
alter table public.jg_night_people enable row level security;
revoke all on public.jg_night_people from anon, authenticated;

-- Answers from people without an account, one per device: the device keeps the secret token to change its answer.
create table if not exists public.jg_night_guests (
  id uuid primary key default gen_random_uuid(),
  night_id uuid not null references public.jg_game_nights (id) on delete cascade,
  token uuid not null,
  name text not null check (char_length(name) between 1 and 30),
  answer text not null check (answer in ('yes', 'no')),
  answered_at timestamptz not null default now(),
  unique (night_id, token)
);
alter table public.jg_night_guests enable row level security;
revoke all on public.jg_night_guests from anon, authenticated;

-- Is p invited to night n? The host, anyone asked, and anyone in the night's group (also people who joined it later).
create or replace function public.jg_night_invited(n uuid, p uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p is not null and exists (
    select 1 from jg_game_nights g where g.id = n and (
      g.host = p
      or exists (select 1 from jg_night_people x where x.night_id = n and x.player_id = p)
      or (g.group_id is not null and exists (select 1 from jg_group_members m where m.group_id = g.group_id and m.player_id = p and m.status = 'member'))));
$$;

-- Everyone invited, the host included (for the notification sender).
create or replace function public.jg_night_people_ids(p_id uuid)
returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct pid), '{}') from (
    select host as pid from jg_game_nights where id = p_id
    union select player_id from jg_night_people where night_id = p_id
    union select m.player_id from jg_game_nights g join jg_group_members m on m.group_id = g.group_id and m.status = 'member' where g.id = p_id
  ) s;
$$;

-- Plan a game night. p_starts: the start time (with its offset); p_tz: the host's time zone name (e.g. 'America/Chicago').
-- p_group: a group I'm in (or null); p_friends: friends to ask as well. p_code: the room code the host picked, 5 letters
-- or numbers (left out: a random one). Returns { id, code }.
drop function if exists public.jg_night_create(text, text, timestamptz, text, text, uuid, uuid[]);   -- before p_code
create or replace function public.jg_night_create(p_game text, p_label text, p_starts timestamptz, p_tz text, p_note text,
  p_group uuid, p_friends uuid[], p_code text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); nid uuid; c text; who uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if coalesce(p_game, '') !~ '^[a-z0-9-]{1,40}$' then raise exception 'Pick a game.'; end if;
  if p_starts is null or p_starts < now() - interval '10 minutes' then raise exception 'Pick a time that hasn’t passed yet.'; end if;
  if p_starts > now() + interval '180 days' then raise exception 'Pick a time in the next 6 months.'; end if;
  if p_group is not null and not jg_in_group(p_group, me) then raise exception 'You aren’t in that group.'; end if;
  if p_group is null and coalesce(array_length(p_friends, 1), 0) = 0 then raise exception 'Pick a group or some friends to invite.'; end if;
  if coalesce(array_length(p_friends, 1), 0) > 50 then raise exception 'You can pick up to 50 friends.'; end if;
  if (select count(*) from jg_game_nights where host = me and not cancelled and starts_at > now()) >= 20 then
    raise exception 'You already have 20 game nights planned.';
  end if;
  if (select count(*) from jg_game_nights where host = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That’s a lot of game nights for one day. Try again tomorrow.';
  end if;
  c := upper(btrim(coalesce(p_code, '')));
  if c <> '' then
    if c !~ '^[A-Z0-9]{5}$' then raise exception 'The room code needs 5 letters or numbers.'; end if;
    -- two game nights of the same game at about the same time can't share a room
    if exists (select 1 from jg_game_nights where game = p_game and code = c and not cancelled
        and starts_at between p_starts - interval '8 hours' and p_starts + interval '8 hours') then
      raise exception 'Another game night around then is using the code %. Pick a different one.', c;
    end if;
  else c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 5));
  end if;
  insert into jg_game_nights (host, group_id, game, label, starts_at, tz, note, code)
    values (me, p_group, p_game, left(coalesce(p_label, ''), 60), p_starts, left(coalesce(nullif(btrim(p_tz), ''), 'UTC'), 60),
      left(btrim(coalesce(p_note, '')), 200), c)
    returning id into nid;
  -- the host is coming
  insert into jg_night_people (night_id, player_id, answer, answered_at) values (nid, me, 'yes', now());
  if p_group is not null then
    insert into jg_night_people (night_id, player_id)
      select nid, player_id from jg_group_members where group_id = p_group and status = 'member' and player_id <> me
      on conflict do nothing;
  end if;
  foreach who in array coalesce(p_friends, '{}') loop
    if who <> me and jg_is_friend(me, who) then
      insert into jg_night_people (night_id, player_id) values (nid, who) on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('id', nid, 'code', c);
end;
$$;

-- One game night as a JSON object, for someone who is invited (p_full) or for anyone with the link (no list of people).
create or replace function public.jg_night_json(g jg_game_nights, p_full boolean)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'game', g.game, 'label', g.label, 'startsAt', g.starts_at, 'tz', g.tz, 'note', g.note,
    'host', g.host, 'hostName', (select name from pinochle_players where id = g.host),
    'code', g.code, 'room', coalesce(g.room, g.code), 'openedAt', g.opened_at, 'cancelled', g.cancelled,
    'invited', p_full, 'isHost', coalesce(g.host = auth.uid(), false),
    'guests', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'answer', q.answer)
        order by (q.answer = 'yes') desc, q.answered_at), '[]'::jsonb) from jg_night_guests q where q.night_id = g.id))
  || case when not p_full then jsonb_build_object(
    -- with just the link: the names of those who answered, no account ids
    'going', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', case when jg_hidden_from_me(p.id) then '🙈 Hidden' else p.name end, 'answer', x.answer)
        order by (x.answer = 'yes') desc, x.answered_at), '[]'::jsonb)
      from jg_night_people x join pinochle_players p on p.id = x.player_id
      where x.night_id = g.id and x.answer is not null))
  else jsonb_build_object(
    'group', g.group_id,
    'groupName', (select name from jg_groups where id = g.group_id),
    'groupEmoji', (select emoji from jg_groups where id = g.group_id),
    'me', (select answer from jg_night_people where night_id = g.id and player_id = auth.uid()),
    'yes', (select count(*) from jg_night_people where night_id = g.id and answer = 'yes')
         + (select count(*) from jg_night_guests where night_id = g.id and answer = 'yes'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar, 'answer', x.answer)
        order by (x.answer = 'yes') desc nulls last, (x.answer = 'no') nulls first, lower(p.name)), '[]'::jsonb)
      from (select pid, (select answer from jg_night_people where night_id = g.id and player_id = pid) as answer
            from unnest(jg_night_people_ids(g.id)) as pid) x
      join pinochle_players p on p.id = x.pid)) end;
$$;

-- My game nights that haven't ended (from 4 hours ago on), soonest first, cancelled ones only for a day.
create or replace function public.jg_nights_mine()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jg_night_json(g, true) - 'people' order by g.starts_at), '[]'::jsonb)
  from jg_game_nights g
  where g.starts_at > now() - interval '4 hours'
    and (not g.cancelled or g.starts_at > now() - interval '1 day')
    and jg_night_invited(g.id, auth.uid());
$$;

-- One game night. Anyone with the link sees the game, the time, the host, the room code and who answered (so a link
-- shared outside the site still works); people who are invited also see who hasn't answered yet.
create or replace function public.jg_night_get(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jg_night_json(g, jg_night_invited(g.id, auth.uid())) from jg_game_nights g where g.id = p_id;
$$;

-- 👍 Coming / 👎 Can't come (null takes the answer back). Anyone signed in who has the link can answer; answering
-- puts the game night on their account (home page row and ⏰ reminder).
create or replace function public.jg_night_answer(p_id uuid, p_answer text)
returns void
language plpgsql security definer set search_path = public as $$
declare g jg_game_nights; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_answer is not null and p_answer not in ('yes', 'no') then raise exception 'Say yes or no.'; end if;
  select * into g from jg_game_nights where id = p_id for update;
  if g.id is null then raise exception 'That game night wasn’t found.'; end if;
  if not jg_night_invited(p_id, me) then
    if p_answer is null then return; end if;
    if g.cancelled or now() > g.starts_at + interval '6 hours' then raise exception 'That game night is over.'; end if;
    if (select count(*) from jg_night_people where night_id = p_id) >= 100 then raise exception 'That game night is full.'; end if;
  end if;
  insert into jg_night_people (night_id, player_id, answer, answered_at) values (p_id, me, p_answer, now())
    on conflict (night_id, player_id) do update set answer = excluded.answer, answered_at = now();
end;
$$;

-- 👍 / 👎 from someone without an account. p_token is made up by their device, so only it can change the answer.
create or replace function public.jg_night_guest_answer(p_id uuid, p_token uuid, p_name text, p_answer text)
returns void
language plpgsql security definer set search_path = public as $$
declare g jg_game_nights; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if p_token is null then raise exception 'Something went wrong. Reload the page.'; end if;
  if char_length(n) < 1 or char_length(n) > 30 then raise exception 'Type your name (up to 30 letters).'; end if;
  if coalesce(p_answer, '') not in ('yes', 'no') then raise exception 'Say yes or no.'; end if;
  select * into g from jg_game_nights where id = p_id for update;
  if g.id is null then raise exception 'That game night wasn’t found.'; end if;
  if g.cancelled or now() > g.starts_at + interval '6 hours' then raise exception 'That game night is over.'; end if;
  if not exists (select 1 from jg_night_guests where night_id = p_id and token = p_token)
     and (select count(*) from jg_night_guests where night_id = p_id) >= 60 then
    raise exception 'The guest list is full.';
  end if;
  insert into jg_night_guests (night_id, token, name, answer) values (p_id, p_token, n, p_answer)
    on conflict (night_id, token) do update set name = excluded.name, answer = excluded.answer, answered_at = now();
end;
$$;

-- Someone answered as a guest and then signed in on the same device: move that answer to their account.
create or replace function public.jg_night_guest_claim(p_id uuid, p_token uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare a text;
begin
  if auth.uid() is null then return; end if;
  select answer into a from jg_night_guests where night_id = p_id and token = p_token;
  if a is null then return; end if;
  if (select answer from jg_night_people where night_id = p_id and player_id = auth.uid()) is null then
    perform jg_night_answer(p_id, a);
  end if;
  delete from jg_night_guests where night_id = p_id and token = p_token;
end;
$$;

-- The host takes a guest's name off the list (a double or a prank).
create or replace function public.jg_night_guest_remove(p_id uuid, p_guest uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_game_nights where id = p_id and host = auth.uid()) then raise exception 'Only the host can do that.'; end if;
  delete from jg_night_guests where night_id = p_id and id = p_guest;
end;
$$;

-- The room was just opened (lobbyhelp.js, from the device that tapped "Open the room" on the game night's page).
-- The host can open it from 2 hours before; anyone invited can open it once the start time has come, if the host hasn't.
-- p_room: the room's code (normally the saved one). Returns { notify } (true: the site asks jg-push to tell everyone).
create or replace function public.jg_night_opened(p_id uuid, p_room text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare g jg_game_nights; me uuid := auth.uid(); r text := upper(btrim(coalesce(p_room, '')));
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into g from jg_game_nights where id = p_id;
  if g.id is null or g.cancelled then return jsonb_build_object('notify', false); end if;
  if r !~ '^[A-Z0-9]{4,8}$' then raise exception 'That room code doesn’t look right.'; end if;
  if not (
       (g.host = me and now() > g.starts_at - interval '2 hours')
    or (jg_night_invited(p_id, me) and now() > g.starts_at - interval '5 minutes'))
     or now() > g.starts_at + interval '6 hours' then
    return jsonb_build_object('notify', false);
  end if;
  update jg_game_nights set room = r, opened_at = now() where id = p_id;
  return jsonb_build_object('notify', true);
end;
$$;

-- The host cancels a game night (everyone is told).
create or replace function public.jg_night_cancel(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_game_nights where id = p_id and host = auth.uid()) then raise exception 'Only the host can cancel it.'; end if;
  update jg_game_nights set cancelled = true where id = p_id;
end;
$$;

-- The host moves a game night to another time (the ⏰ reminder is sent again for the new time).
create or replace function public.jg_night_move(p_id uuid, p_starts timestamptz, p_tz text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_game_nights where id = p_id and host = auth.uid() and not cancelled) then raise exception 'Only the host can change it.'; end if;
  if p_starts is null or p_starts < now() - interval '10 minutes' then raise exception 'Pick a time that hasn’t passed yet.'; end if;
  if p_starts > now() + interval '180 days' then raise exception 'Pick a time in the next 6 months.'; end if;
  update jg_game_nights set starts_at = p_starts, tz = left(coalesce(nullif(btrim(p_tz), ''), tz), 60), reminded_at = null,
    room = null, opened_at = null, open_pushed_at = null where id = p_id;
end;
$$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.jg_night_invited(uuid, uuid) from public, anon, authenticated;
revoke all on function public.jg_night_people_ids(uuid) from public, anon, authenticated;
revoke all on function public.jg_night_json(jg_game_nights, boolean) from public, anon, authenticated;
revoke all on function public.jg_night_create(text, text, timestamptz, text, text, uuid, uuid[], text) from public, anon;
revoke all on function public.jg_nights_mine() from public, anon;
revoke all on function public.jg_night_get(uuid) from public;
revoke all on function public.jg_night_answer(uuid, text) from public, anon;
revoke all on function public.jg_night_opened(uuid, text) from public, anon;
revoke all on function public.jg_night_cancel(uuid) from public, anon;
revoke all on function public.jg_night_move(uuid, timestamptz, text) from public, anon;
grant execute on function public.jg_night_create(text, text, timestamptz, text, text, uuid, uuid[], text) to authenticated;
grant execute on function public.jg_nights_mine() to authenticated;
grant execute on function public.jg_night_get(uuid) to anon, authenticated;
grant execute on function public.jg_night_answer(uuid, text) to authenticated;
revoke all on function public.jg_night_guest_answer(uuid, uuid, text, text) from public;
revoke all on function public.jg_night_guest_claim(uuid, uuid) from public, anon;
revoke all on function public.jg_night_guest_remove(uuid, uuid) from public, anon;
grant execute on function public.jg_night_guest_answer(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.jg_night_guest_claim(uuid, uuid) to authenticated;
grant execute on function public.jg_night_guest_remove(uuid, uuid) to authenticated;
grant execute on function public.jg_night_opened(uuid, text) to authenticated;
grant execute on function public.jg_night_cancel(uuid) to authenticated;
grant execute on function public.jg_night_move(uuid, timestamptz, text) to authenticated;

-- The notification sender (supabase/functions/jg-push) reads the game nights and marks what it sent, with the service role key.
grant select, update on public.jg_game_nights to service_role;
grant select on public.jg_night_people to service_role;
grant execute on function public.jg_night_people_ids(uuid) to service_role;
grant select on public.pinochle_players to service_role;
