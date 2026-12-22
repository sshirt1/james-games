-- James Games: private usage counts (how many people visit, and which games get played),
-- shown on stats/usage.html to the site's owner(s) only.
--
-- Run this whole file once in Supabase (SQL Editor → New query → paste → Run). It is safe to run again.
-- Then make yourself the owner (use your name as it shows on the Leaderboard):
--
--     select jg_make_owner('James');
--
-- What is recorded: a made-up device number (kept only in that device's browser), the game,
-- whether the page was opened or a game was started or joined, a scrambled game number (so the people
-- in one online game can be counted together), whether someone was signed in, the device's time zone
-- setting (like America/Chicago) and the time. No names, no IP addresses, nothing typed in the games.

create table if not exists public.jg_owners (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.jg_owners enable row level security;   -- no policies: only the functions below read it

create table if not exists public.jg_usage (
  id bigserial primary key,
  at timestamptz not null default now(),
  device text not null check (device ~ '^[a-z0-9]{8,32}$'),
  kind text not null check (kind in ('open', 'start', 'join')),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  signed_in boolean not null default false
);
create index if not exists jg_usage_at on public.jg_usage (at);
create index if not exists jg_usage_device on public.jg_usage (device, game, kind, at);
alter table public.jg_usage enable row level security;    -- no policies: nobody can read or change rows directly

-- Added later (safe to run again): which game a start or join belongs to, and the device's time zone.
alter table public.jg_usage add column if not exists gid text;   -- a scrambled number for one game: host and joiners share it
alter table public.jg_usage add column if not exists tz text;    -- the device's time zone setting, like America/Chicago
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'jg_usage_gid_ok') then
    alter table public.jg_usage add constraint jg_usage_gid_ok check (gid is null or gid ~ '^[a-z0-9]{1,24}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jg_usage_tz_ok') then
    alter table public.jg_usage add constraint jg_usage_tz_ok check (tz is null or (length(tz) <= 40 and tz ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$'));
  end if;
end $$;
create index if not exists jg_usage_gid on public.jg_usage (game, gid) where gid is not null;

-- Called by every page: kind 'open' (page opened), 'start' (a game started on this device, offline
-- or as the host) or 'join' (an online game started for someone who joined it). p_gid and p_tz are optional
-- (older copies of the site don't send them).
drop function if exists public.jg_log(text, text, text, boolean);   -- the old version without p_gid / p_tz
create or replace function public.jg_log(p_device text, p_kind text, p_game text, p_signed boolean default false,
                                         p_gid text default null, p_tz text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  g text := case when p_gid ~ '^[a-z0-9]{1,24}$' then p_gid end;
  z text := case when length(p_tz) <= 40 and p_tz ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$' then p_tz end;
begin
  if p_device !~ '^[a-z0-9]{8,32}$' or p_kind not in ('open', 'start', 'join') or p_game !~ '^[a-z0-9-]{1,32}$' then
    return;   -- quietly ignore anything odd
  end if;
  -- a device clock set to UTC is a test browser on a server (iPads, phones and home computers use a real place)
  if p_tz ~* '^(utc|gmt|etc/|universal|zulu)' then return; end if;
  if p_kind = 'open' then g := null; end if;
  if g is not null then
    -- one start or join per device for each game
    if exists (select 1 from jg_usage where device = p_device and game = p_game and gid = g and kind in ('start', 'join')) then return; end if;
  -- don't count reloads: one 'open' per device and game every 30 minutes, one start every 15 seconds
  elsif exists (select 1 from jg_usage where device = p_device and game = p_game and kind = p_kind
             and at > now() - case when p_kind = 'open' then interval '30 minutes' else interval '15 seconds' end) then
    return;
  end if;
  insert into jg_usage (device, kind, game, signed_in, gid, tz) values (p_device, p_kind, p_game, coalesce(p_signed, false), g, z);
end $$;
grant execute on function public.jg_log(text, text, text, boolean, text, text) to anon, authenticated;

-- Is the signed-in player an owner? (The Leaderboard shows the 📈 Usage button only to owners.)
create or replace function public.jg_am_owner()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jg_owners where player_id = auth.uid());
$$;
grant execute on function public.jg_am_owner() to anon, authenticated;

-- Make a player an owner. Only from the SQL Editor: the website can't call it.
create or replace function public.jg_make_owner(p_name text)
returns text
language plpgsql security definer set search_path = public as $$
declare who uuid; nm text;
begin
  select id, name into who, nm from pinochle_players where lower(name) = lower(btrim(coalesce(p_name, '')));
  if who is null then raise exception 'No player called "%". Check the spelling on the Leaderboard.', p_name; end if;
  insert into jg_owners (player_id) values (who) on conflict do nothing;
  return nm || ' can now open the 📈 Usage page (from the Leaderboard, while signed in).';
end $$;
revoke all on function public.jg_make_owner(text) from public, anon, authenticated;

-- Games played from p_from on: totals for the whole site and a row for each game. Used by jg_usage_summary only.
--   people = different devices that started or joined a game; games = each game once (an online game counts once
--   however many join it); online = games that 2 or more devices played together; hosts / joiners = devices that
--   started / joined a game; avgPeople = average devices in one game (games that send a game number only).
drop function if exists public.jg_usage_period(timestamptz);   -- older version without p_games
create or replace function public.jg_usage_period(p_from timestamptz, p_games text[] default null)
returns jsonb
language sql stable set search_path = public as $$
  with r as (select * from jg_usage where kind in ('start', 'join') and (p_from is null or at >= p_from) and (p_games is null or game = any(p_games))),
  per as (select game, gid, count(distinct device) as n from r where gid is not null group by game, gid),
  agg as (select game,
            count(distinct device) as people,
            count(*) filter (where kind = 'start' and gid is null) as loose,
            count(*) filter (where kind = 'join') as joins,
            count(distinct device) filter (where kind = 'start') as hosts,
            count(distinct device) filter (where kind = 'join') as joiners
          from r group by game),
  gg as (select game, count(*) as gids, count(*) filter (where n > 1) as online, avg(n) as avgn from per group by game),
  rows as (select a.game, a.people, a.joins, a.hosts, a.joiners,
             coalesce(g.gids, 0) + a.loose as games, coalesce(g.online, 0) as online, round(g.avgn, 1) as avgn
           from agg a left join gg g using (game))
  select jsonb_build_object(
    'people', (select count(distinct device) from r),
    'hosts', (select count(distinct device) from r where kind = 'start'),
    'joiners', (select count(distinct device) from r where kind = 'join'),
    'signed', (select count(distinct device) from r where signed_in),
    'games', (select coalesce(sum(games), 0) from rows),
    'online', (select coalesce(sum(online), 0) from rows),
    'joins', (select count(*) from r where kind = 'join'),
    'avgOnline', (select round(avg(n), 1) from per where n > 1),
    'sizes', jsonb_build_array(
      (select count(*) from per where n = 1), (select count(*) from per where n = 2), (select count(*) from per where n = 3),
      (select count(*) from per where n = 4), (select count(*) from per where n >= 5)),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('game', game, 'people', people, 'games', games, 'online', online,
        'joins', joins, 'hosts', hosts, 'joiners', joiners, 'avgPeople', avgn) order by games desc, people desc, game) from rows), '[]'::jsonb));
$$;
revoke all on function public.jg_usage_period(timestamptz, text[]) from public, anon, authenticated;

-- The Usage page's charts from p_from on (all time when null), in the viewer's time zone p_tz:
--   series: one bar per hour (p_hourly, for "today") or per day, with people (devices) and plays (starts + joins);
--   seriesGames: plays per bar and game, so the page can split them into card, board and kids games;
--   hours / weekdays: plays by hour of the day and by day of the week (1 = Monday);
--   places: devices by time zone, each device once (its latest zone). Always the whole site: p_games is ignored
--   here, so places + placesUnknown adds up to the Devices tiles. placesUnknown = devices with no real zone
--   (seen only before time zones were recorded, or set to UTC / Etc, which only test browsers on servers use).
drop function if exists public.jg_usage_charts(timestamptz, text, boolean);   -- older version without p_games
create or replace function public.jg_usage_charts(p_from timestamptz, p_tz text, p_hourly boolean, p_games text[] default null)
returns jsonb
language plpgsql stable set search_path = public as $$
declare
  first_at timestamptz := coalesce(p_from, (select min(at) from jg_usage), now());
  step interval := case when p_hourly then interval '1 hour' else interval '1 day' end;
  fmt text := case when p_hourly then 'YYYY-MM-DD"T"HH24' else 'YYYY-MM-DD' end;
  res jsonb;
begin
  with dz as (   -- each device once, in the last time zone it sent (null when it never sent a real one)
    select device, (array_agg(tz order by at desc) filter (where tz is not null and tz !~* '^(utc|gmt|etc/|universal|zulu)'))[1] as z
    from jg_usage where at >= first_at group by device)
  select jsonb_build_object(
    'hourly', p_hourly,
    'series', (select jsonb_agg(jsonb_build_object(
        'b', to_char(b, fmt),
        'people', (select count(distinct device) from jg_usage where (p_games is null or game = any(p_games)) and at >= (b at time zone p_tz) and at < ((b + step) at time zone p_tz)),
        'plays', (select count(*) from jg_usage where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= (b at time zone p_tz) and at < ((b + step) at time zone p_tz)))
        order by b)
      from generate_series(date_trunc(case when p_hourly then 'hour' else 'day' end, first_at at time zone p_tz),
                           date_trunc(case when p_hourly then 'hour' else 'day' end, now() at time zone p_tz), step) b),
    'seriesGames', coalesce((select jsonb_agg(jsonb_build_object('b', bb, 'game', game, 'starts', s, 'joins', j) order by bb, game) from (
        select to_char(at at time zone p_tz, fmt) as bb, game,
               count(*) filter (where kind = 'start') as s, count(*) filter (where kind = 'join') as j
        from jg_usage where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1, 2) x), '[]'::jsonb),
    'hours', (select jsonb_agg(coalesce(c, 0) order by h) from generate_series(0, 23) h
              left join (select extract(hour from at at time zone p_tz)::int as hr, count(*) as c from jg_usage
                         where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1) x on x.hr = h),
    'weekdays', (select jsonb_agg(coalesce(c, 0) order by d) from generate_series(1, 7) d
              left join (select extract(isodow from at at time zone p_tz)::int as dw, count(*) as c from jg_usage
                         where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1) x on x.dw = d),
    'places', coalesce((select jsonb_agg(jsonb_build_object('tz', z, 'people', c) order by c desc, z) from (
        select z, count(*) as c from dz where z is not null group by z) x), '[]'::jsonb),
    'placesUnknown', (select count(*) from dz where z is null)
  ) into res;
  return res;
end $$;
revoke all on function public.jg_usage_charts(timestamptz, text, boolean, text[]) from public, anon, authenticated;

-- Everything the Usage page shows, for owners only. p_tz is the viewer's time zone, so "today" is their today.
-- The % changes compare with the same point in the period before (today so far with yesterday up to this time).
-- p_games: only these game folders in the Games section and everything below it (the page's game type filter);
-- null = every game. The Devices tiles and the places list always count the whole site.
drop function if exists public.jg_usage_summary(text);   -- older version without p_games
create or replace function public.jg_usage_summary(p_tz text default 'UTC', p_games text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  vtz text := case when exists (select 1 from pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
  today timestamptz := date_trunc('day', now() at time zone vtz) at time zone vtz;
  res jsonb;
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then
    raise exception 'not_owner';
  end if;
  select jsonb_build_object(
    'tz', vtz,
    'since', (select min(at) from jg_usage),
    'people', jsonb_build_object(
      'today', (select count(distinct device) from jg_usage where at >= today),
      'todayPrev', (select count(distinct device) from jg_usage where at >= today - interval '1 day' and at < now() - interval '1 day'),
      'week', (select count(distinct device) from jg_usage where at >= today - interval '6 days'),
      'weekPrev', (select count(distinct device) from jg_usage where at >= today - interval '13 days' and at < now() - interval '7 days'),
      'month', (select count(distinct device) from jg_usage where at >= today - interval '29 days'),
      'monthPrev', (select count(distinct device) from jg_usage where at >= today - interval '59 days' and at < now() - interval '30 days'),
      'all', (select count(distinct device) from jg_usage),
      'signedWeek', (select count(distinct device) from jg_usage where at >= today - interval '6 days' and signed_in),
      'signedWeekPrev', (select count(distinct device) from jg_usage where at >= today - interval '13 days' and at < now() - interval '7 days' and signed_in)),
    'accounts', jsonb_build_object(
      'total', (select count(*) from pinochle_players),
      'newWeek', (select count(*) from pinochle_players where created_at >= today - interval '6 days'),
      'newWeekPrev', (select count(*) from pinochle_players where created_at >= today - interval '13 days' and created_at < now() - interval '7 days'),
      'newMonth', (select count(*) from pinochle_players where created_at >= today - interval '29 days')),
    'periods', jsonb_build_object(
      'today', jg_usage_period(today, p_games),
      'week', jg_usage_period(today - interval '6 days', p_games),
      'month', jg_usage_period(today - interval '29 days', p_games),
      'all', jg_usage_period(null, p_games)),
    -- the charts lower down, for the same four periods (today goes hour by hour, the others day by day)
    'charts', jsonb_build_object(
      'today', jg_usage_charts(today, vtz, true, p_games),
      'week', jg_usage_charts(today - interval '6 days', vtz, false, p_games),
      'month', jg_usage_charts(today - interval '29 days', vtz, false, p_games),
      'all', jg_usage_charts(null, vtz, false, p_games)),
    -- kept for older copies of the Usage page
    'games', coalesce((select jsonb_agg(g order by (g ->> 'startsWeek')::int desc, (g ->> 'opensWeek')::int desc, g ->> 'game') from (
      select jsonb_build_object(
        'game', game,
        'opensWeek', count(*) filter (where kind = 'open' and at >= today - interval '6 days'),
        'startsWeek', count(*) filter (where kind = 'start' and at >= today - interval '6 days'),
        'startsAll', count(*) filter (where kind = 'start'),
        'joinsWeek', count(*) filter (where kind = 'join' and at >= today - interval '6 days'),
        'joinsAll', count(*) filter (where kind = 'join'),
        'peopleWeek', count(distinct device) filter (where at >= today - interval '6 days')) as g
      from jg_usage group by game) x), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'people', (select count(distinct device) from jg_usage where at >= (d at time zone vtz) and at < ((d + interval '1 day') at time zone vtz)),
        'starts', (select count(*) from jg_usage where kind in ('start', 'join') and at >= (d at time zone vtz) and at < ((d + interval '1 day') at time zone vtz)))
        order by d)
      from generate_series((today at time zone vtz) - interval '29 days', (today at time zone vtz), interval '1 day') d),
    -- games played per day and game over the last 30 days, so the page can split them into
    -- card, board and kids games (the page knows which game is which)
    'dayGames', coalesce((select jsonb_agg(jsonb_build_object('day', dd, 'game', game, 'starts', s, 'joins', j) order by dd, game) from (
      select to_char(at at time zone vtz, 'YYYY-MM-DD') as dd, game,
             count(*) filter (where kind = 'start') as s, count(*) filter (where kind = 'join') as j
      from jg_usage
      where kind in ('start', 'join') and at >= today - interval '29 days'
      group by 1, 2) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.jg_usage_summary(text, text[]) from public, anon;
grant execute on function public.jg_usage_summary(text, text[]) to authenticated;
