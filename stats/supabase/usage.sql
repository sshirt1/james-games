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
-- setting (like America/Chicago) and the time. For someone signed in, also how many games of each kind their account
-- played each day (jg_player_days, for the owner's Players list). No IP addresses, nothing typed in the games.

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

-- 👤 What each signed-in player played, one row per player, day (Central time) and game. Only the owner's Players list
-- (jg_usage_players) reads it. It goes when the account goes.
create table if not exists public.jg_player_days (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  day date not null, game text not null, n int not null default 0, last_at timestamptz not null default now(),
  primary key (player_id, day, game)
);
-- 🧹 Days older than 90 are squeezed into these by jg_usage_tidy() and leave jg_usage. "All time" adds them back in.
create table if not exists public.jg_usage_devices (id int generated always as identity primary key, device text not null unique, tz text);
create table if not exists public.jg_usage_days (   -- one row per day, game and device
  day date not null, game text not null, dev int not null references public.jg_usage_devices (id),
  starts int not null default 0, joins int not null default 0, signed boolean not null default false,
  primary key (day, game, dev)
);
create table if not exists public.jg_usage_day_games (   -- games with no number (loose), and with one: how many devices were in each
  day date not null, game text not null, loose int not null default 0, s1 int not null default 0, s2 int not null default 0,
  s3 int not null default 0, s4 int not null default 0, s5 int not null default 0, devs int not null default 0,
  primary key (day, game)
);
create table if not exists public.jg_usage_hours (game text not null, h int not null, n int not null default 0, primary key (game, h));
alter table public.jg_player_days enable row level security; alter table public.jg_usage_devices enable row level security;
alter table public.jg_usage_days enable row level security; alter table public.jg_usage_day_games enable row level security;
alter table public.jg_usage_hours enable row level security;   -- no policies: only the functions below read or write them
revoke all on public.jg_player_days, public.jg_usage_devices, public.jg_usage_days, public.jg_usage_day_games, public.jg_usage_hours from public, anon, authenticated;

-- Called by every page: kind 'open' (page opened), 'start' (a game started on this device, offline
-- or as the host) or 'join' (an online game started for someone who joined it). p_gid and p_tz are optional
-- (older copies of the site don't send them).
drop function if exists public.jg_log(text, text, text, boolean);   -- the old version without p_gid / p_tz
drop function if exists public.jg_log(text, text, text, boolean, text, text);   -- the version without p_player
create or replace function public.jg_log(p_device text, p_kind text, p_game text, p_signed boolean default false,
                                         p_gid text default null, p_tz text default null, p_player uuid default null)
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
  if p_kind <> 'open' and p_player is not null and exists (select 1 from pinochle_players where id = p_player) then
    insert into jg_player_days as t (player_id, day, game, n) values (p_player, (now() at time zone 'America/Chicago')::date, p_game, 1)
      on conflict (player_id, day, game) do update set n = t.n + 1, last_at = now();
  end if;
end $$;
grant execute on function public.jg_log(text, text, text, boolean, text, text, uuid) to anon, authenticated;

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
  u as (   -- plays per device, with the squeezed older days for "all time"
    select game, device, (kind = 'start')::int as st, (kind = 'join')::int as jn, signed_in as sg from r
    union all
    select d.game, v.device, d.starts, d.joins, d.signed from jg_usage_days d join jg_usage_devices v on v.id = d.dev
    where p_from is null and d.starts + d.joins > 0 and (p_games is null or d.game = any(p_games))),
  per as (select game, gid, count(distinct device) as n from r where gid is not null group by game, gid),
  sz as (   -- per game: games without a number, and games with 1, 2, 3, 4 and 5 or more devices
    select game, 0::bigint as loose, count(*) filter (where n = 1) as s1, count(*) filter (where n = 2) as s2, count(*) filter (where n = 3) as s3,
           count(*) filter (where n = 4) as s4, count(*) filter (where n >= 5) as s5, sum(n)::bigint as devs from per group by game
    union all select game, count(*), 0, 0, 0, 0, 0, 0 from r where kind = 'start' and gid is null group by game
    union all select game, loose, s1, s2, s3, s4, s5, devs from jg_usage_day_games where p_from is null and (p_games is null or game = any(p_games))),
  gg as (select game, sum(loose) as loose, sum(s1) as s1, sum(s2) as s2, sum(s3) as s3, sum(s4) as s4, sum(s5) as s5, sum(devs) as devs from sz group by game),
  agg as (select game, count(distinct device) as people, sum(jn) as joins,
            count(distinct device) filter (where st > 0) as hosts, count(distinct device) filter (where jn > 0) as joiners
          from u group by game),
  rows as (select a.game, a.people, a.joins, a.hosts, a.joiners, coalesce(loose + s1 + s2 + s3 + s4 + s5, 0) as games,
             coalesce(s2 + s3 + s4 + s5, 0) as online, round(devs / nullif(s1 + s2 + s3 + s4 + s5, 0), 1) as avgn
           from agg a left join gg using (game))
  select jsonb_build_object(
    'people', (select count(distinct device) from u),
    'hosts', (select count(distinct device) from u where st > 0),
    'joiners', (select count(distinct device) from u where jn > 0),
    'signed', (select count(distinct device) from u where sg),
    'games', (select coalesce(sum(games), 0) from rows),
    'online', (select coalesce(sum(online), 0) from rows),
    'joins', (select coalesce(sum(jn), 0) from u),
    'avgOnline', (select round(sum(devs - s1) / nullif(sum(s2 + s3 + s4 + s5), 0), 1) from gg),
    'sizes', (select jsonb_build_array(coalesce(sum(s1), 0), coalesce(sum(s2), 0), coalesce(sum(s3), 0), coalesce(sum(s4), 0), coalesce(sum(s5), 0)) from gg),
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
  first_at timestamptz := coalesce(p_from, (select min(day)::timestamp at time zone 'America/Chicago' from jg_usage_days), (select min(at) from jg_usage), now());
  old boolean := p_from is null;   -- "all time" also counts the squeezed older days
  step interval := case when p_hourly then interval '1 hour' else interval '1 day' end;
  fmt text := case when p_hourly then 'YYYY-MM-DD"T"HH24' else 'YYYY-MM-DD' end;
  res jsonb;
begin
  with dz as (   -- each device once, in the last time zone it sent (null when it never sent a real one)
    select device, (array_agg(tz order by at desc) filter (where tz is not null and tz !~* '^(utc|gmt|etc/|universal|zulu)'))[1] as z
    from jg_usage where at >= first_at group by device),
  du as (   -- the same, with devices only seen in the older days
    select coalesce(dz.device, v.device) as device, coalesce(dz.z, v.tz) as z
    from dz full join (select * from jg_usage_devices where old) v on v.device = dz.device),
  od as (select d.*, v.device from jg_usage_days d join jg_usage_devices v on v.id = d.dev where old and (p_games is null or d.game = any(p_games)))
  select jsonb_build_object(
    'hourly', p_hourly,
    'series', (select jsonb_agg(jsonb_build_object(
        'b', to_char(b, fmt),
        'people', (select count(distinct device) from (select device from jg_usage where (p_games is null or game = any(p_games)) and at >= (b at time zone p_tz) and at < ((b + step) at time zone p_tz)
                   union all select device from od where day = b::date) q),
        'plays', (select count(*) from jg_usage where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= (b at time zone p_tz) and at < ((b + step) at time zone p_tz))
                 + coalesce((select sum(starts + joins) from od where day = b::date), 0))
        order by b)
      from generate_series(date_trunc(case when p_hourly then 'hour' else 'day' end, first_at at time zone p_tz),
                           date_trunc(case when p_hourly then 'hour' else 'day' end, now() at time zone p_tz), step) b),
    'seriesGames', coalesce((select jsonb_agg(jsonb_build_object('b', bb, 'game', game, 'starts', s, 'joins', j) order by bb, game) from (
        select bb, game, sum(s) as s, sum(j) as j from (
          select to_char(at at time zone p_tz, fmt) as bb, game,
                 count(*) filter (where kind = 'start') as s, count(*) filter (where kind = 'join') as j
          from jg_usage where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1, 2
          union all select to_char(day, fmt), game, sum(starts), sum(joins) from od where starts + joins > 0 group by 1, 2) y group by 1, 2) x), '[]'::jsonb),
    'hours', (select jsonb_agg(coalesce(c, 0) + coalesce((select sum(o.n) from jg_usage_hours o where old and o.h = gh.h and (p_games is null or o.game = any(p_games))), 0) order by gh.h) from generate_series(0, 23) gh(h)
              left join (select extract(hour from at at time zone p_tz)::int as hr, count(*) as c from jg_usage
                         where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1) x on x.hr = gh.h),
    'weekdays', (select jsonb_agg(coalesce(c, 0) + coalesce((select sum(starts + joins) from od where extract(isodow from day) = d), 0) order by d) from generate_series(1, 7) d
              left join (select extract(isodow from at at time zone p_tz)::int as dw, count(*) as c from jg_usage
                         where (p_games is null or game = any(p_games)) and kind in ('start', 'join') and at >= first_at group by 1) x on x.dw = d),
    'places', coalesce((select jsonb_agg(jsonb_build_object('tz', z, 'people', c) order by c desc, z) from (
        select z, count(*) as c from du where z is not null group by z) x), '[]'::jsonb),
    'placesUnknown', (select count(*) from du where z is null)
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
    'since', coalesce((select min(day)::timestamp at time zone 'America/Chicago' from jg_usage_days), (select min(at) from jg_usage)),
    'people', jsonb_build_object(
      'today', (select count(distinct device) from jg_usage where at >= today),
      'todayPrev', (select count(distinct device) from jg_usage where at >= today - interval '1 day' and at < now() - interval '1 day'),
      'week', (select count(distinct device) from jg_usage where at >= today - interval '6 days'),
      'weekPrev', (select count(distinct device) from jg_usage where at >= today - interval '13 days' and at < now() - interval '7 days'),
      'month', (select count(distinct device) from jg_usage where at >= today - interval '29 days'),
      'monthPrev', (select count(distinct device) from jg_usage where at >= today - interval '59 days' and at < now() - interval '30 days'),
      'all', (select count(*) from (select device from jg_usage union select device from jg_usage_devices) q),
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

-- 👤 Players: who played what, for owners only. Counting by name began when p_player was added to jg_log(), so 'since' says
-- from when. Days are Central time. Someone signed in on two devices is one player. guests = plays while signed out, by device.
create or replace function public.jg_usage_players(p_games text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t date := (now() at time zone 'America/Chicago')::date; first_day date := (select min(day) from jg_player_days);
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return jsonb_build_object('since', first_day, 'periods', (select jsonb_object_agg(k, (
    with r as (select * from jg_player_days where (d0 is null or day >= d0) and (p_games is null or game = any(p_games))),
    g as (select player_id, game, sum(n) as n from r group by 1, 2),
    p as (select player_id, sum(n) as n, count(distinct day) as days, max(last_at) as last_at from r group by 1),
    q as (select device, game from jg_usage where kind in ('start', 'join') and not signed_in and (p_games is null or game = any(p_games))
          and at >= greatest(d0, first_day)::timestamp at time zone 'America/Chicago')
    select jsonb_build_object(
      'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.player_id, 'name', a.name, 'guest', coalesce((to_jsonb(a) ->> 'guest')::boolean, false), 'n', p.n, 'days', p.days, 'last', p.last_at,
          'top', (select g.game from g where g.player_id = p.player_id order by g.n desc, g.game limit 1)) order by p.n desc, a.name)
        from p join pinochle_players a on a.id = p.player_id), '[]'::jsonb),
      'guests', jsonb_build_object(
        'n', (select count(*) from q) + (select coalesce(sum(starts + joins), 0) from jg_usage_days where d0 is null and not signed and day >= first_day and (p_games is null or game = any(p_games))),
        'devices', (select count(*) from (select device from q union select v.device from jg_usage_days d join jg_usage_devices v on v.id = d.dev
            where d0 is null and not d.signed and d.starts + d.joins > 0 and d.day >= first_day and (p_games is null or d.game = any(p_games))) z),
        'top', (select game from q group by game order by count(*) desc, game limit 1)))))
    from (values ('today', t), ('week', t - 6), ('month', t - 29), ('all', null::date)) v(k, d0)));
end $$;
-- One player's games day by day, newest first (the last 60 days they played), and their games in all.
create or replace function public.jg_usage_player(p uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'n', n, 'games', games) order by day desc) from (
      select day, sum(n) as n, jsonb_agg(jsonb_build_array(game, n) order by n desc, game) as games
      from jg_player_days where player_id = p group by day order by day desc limit 60) x), '[]'::jsonb));
end $$;
revoke all on function public.jg_usage_players(text[]) from public, anon; grant execute on function public.jg_usage_players(text[]) to authenticated;
revoke all on function public.jg_usage_player(uuid) from public, anon; grant execute on function public.jg_usage_player(uuid) to authenticated;

-- 🧹 Squeezes whole days (Central time) older than p_keep days into the small tables above, then deletes them from jg_usage.
-- All in one transaction: if anything fails, nothing changes. Never fewer than 65 days: the page compares up to 60 days back.
create or replace function public.jg_usage_tidy(p_keep int default 90)
returns int
language plpgsql security definer set search_path = public as $$
declare cut timestamptz := ((now() at time zone 'America/Chicago')::date - greatest(p_keep, 65))::timestamp at time zone 'America/Chicago'; gone int;
begin
  if not exists (select 1 from jg_usage where at < cut) then return 0; end if;
  insert into jg_usage_devices as t (device, tz)
    select device, (array_agg(tz order by at desc) filter (where tz is not null and tz !~* '^(utc|gmt|etc/|universal|zulu)'))[1] from jg_usage where at < cut group by device
    on conflict (device) do update set tz = coalesce(excluded.tz, t.tz);
  insert into jg_usage_days as t (day, game, dev, starts, joins, signed)
    select (at at time zone 'America/Chicago')::date, game, v.id, count(*) filter (where kind = 'start'), count(*) filter (where kind = 'join'),
           coalesce(bool_or(signed_in) filter (where kind <> 'open'), false)
    from jg_usage u join jg_usage_devices v using (device) where at < cut group by 1, 2, 3
    on conflict (day, game, dev) do update set starts = t.starts + excluded.starts, joins = t.joins + excluded.joins, signed = t.signed or excluded.signed;
  insert into jg_usage_day_games as t (day, game, loose, s1, s2, s3, s4, s5, devs)
    select day, game, sum(l), sum((k = 1)::int), sum((k = 2)::int), sum((k = 3)::int), sum((k = 4)::int), sum((k >= 5)::int), sum(k) from (
      select (min(at) at time zone 'America/Chicago')::date as day, game, 0 as l, count(distinct device)::int as k
      from jg_usage where at < cut and kind <> 'open' and gid is not null group by game, gid
      union all select (at at time zone 'America/Chicago')::date, game, 1, 0 from jg_usage where at < cut and kind = 'start' and gid is null) x group by 1, 2
    on conflict (day, game) do update set loose = t.loose + excluded.loose, s1 = t.s1 + excluded.s1, s2 = t.s2 + excluded.s2, s3 = t.s3 + excluded.s3,
      s4 = t.s4 + excluded.s4, s5 = t.s5 + excluded.s5, devs = t.devs + excluded.devs;
  insert into jg_usage_hours as t (game, h, n)
    select game, extract(hour from at at time zone 'America/Chicago')::int, count(*) from jg_usage where at < cut and kind <> 'open' group by 1, 2
    on conflict (game, h) do update set n = t.n + excluded.n;
  delete from jg_usage where at < cut;
  get diagnostics gone = row_count;
  return gone;
end $$;
revoke all on function public.jg_usage_tidy(int) from public, anon, authenticated;
-- Every night (09:47 UTC). Needs pg_cron (stats/supabase/game_nights_cron.sql); the same name replaces the old schedule.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then perform cron.schedule('jg-usage-tidy', '47 9 * * *', 'select public.jg_usage_tidy()'); end if;
end $$;
notify pgrst, 'reload schema';
