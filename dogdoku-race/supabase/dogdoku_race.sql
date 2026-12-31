-- Sudogku Race: lifetime stats for signed-in players (dogdoku-race/game.js reports each finished race).
-- It uses the James Games accounts (pinochle_players), and jg_can_see / jg_hidden_from_me from
-- stats/supabase/friends_only.sql and hide_me.sql, which are already set up in the live project.
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Then run stats/supabase/medals.sql
-- again, so Sudogku Race gets its medals and its medal trigger. Safe to run again.

-- ---------------------------------------------------------------- tables
create table if not exists public.dogdoku_race_games (
  id text primary key,
  players int not null check (players between 2 and 8),
  rounds int not null check (rounds between 1 and 20),      -- puzzles raced
  diff text not null check (diff in ('easy', 'medium', 'hard', 'mix')),
  sniffs int not null default 0 check (sniffs between 0 and 2),
  wrong text not null check (wrong in ('out', 'hearts', 'any')),
  seconds int not null default 0,                           -- time for each puzzle (0 = no limit)
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.dogdoku_race_game_players (
  game_id text not null references public.dogdoku_race_games (id) on delete cascade,
  seat int not null check (seat between 0 and 7),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  place int not null check (place between 1 and 8),
  bones int not null default 0,     -- points: 3 for finishing a puzzle first, 2 second, 1 for any other finish
  firsts int not null default 0,    -- puzzles they finished first
  solved int not null default 0,    -- puzzles they finished
  dogs int not null default 0,      -- dogs found
  best_ms int,                      -- their fastest finish in this race (milliseconds)
  primary key (game_id, seat)
);
create index if not exists dogdoku_race_gp_player on public.dogdoku_race_game_players (player_id);

-- Nobody reads or writes the tables directly: only through the functions below (friends-only standings).
alter table public.dogdoku_race_games enable row level security;
alter table public.dogdoku_race_game_players enable row level security;
revoke all on public.dogdoku_race_games from anon, authenticated;
revoke all on public.dogdoku_race_game_players from anon, authenticated;
grant select, insert, update, delete on public.dogdoku_race_games to service_role;
grant select, insert, update, delete on public.dogdoku_race_game_players to service_role;

-- ---------------------------------------------------------------- record a finished race
-- Any signed-in player who was in the race may report it; the first report wins.
create or replace function public.dogdoku_race_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  r int;
  p jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
  big int := 100000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 8 then raise exception 'Need 2 to 8 players.'; end if;
  r := least(greatest(coalesce((g ->> 'rounds')::int, 1), 1), 20);
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from dogdoku_race_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into dogdoku_race_games (id, players, rounds, diff, sniffs, wrong, seconds, started_at, reported_by)
  values (gid, n, r,
    case when g ->> 'diff' in ('easy', 'medium', 'hard', 'mix') then g ->> 'diff' else 'easy' end,
    least(greatest(coalesce((g ->> 'sniffs')::int, 0), 0), 2),
    case when g ->> 'wrong' in ('out', 'hearts', 'any') then g ->> 'wrong' else 'hearts' end,
    least(greatest(coalesce((g ->> 'time')::int, 0), 0), 3600),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into dogdoku_race_game_players (game_id, seat, player_id, name, place, bones, firsts, solved, dogs, best_ms)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      least(greatest(coalesce((p ->> 'place')::int, n), 1), n),
      least(greatest(coalesce((p ->> 'bones')::int, 0), 0), 3 * r),
      least(greatest(coalesce((p ->> 'firsts')::int, 0), 0), r),
      least(greatest(coalesce((p ->> 'solved')::int, 0), 0), r),
      least(greatest(coalesce((p ->> 'dogs')::int, 0), 0), 10 * r),
      case when (p ->> 'bestMs') ~ '^[0-9]+$' then least((p ->> 'bestMs')::bigint, big * 100)::int end);
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- Only numbers where bigger is better: the 🌟 trophies (jg_trophies) and medals take the biggest number of each.
create or replace function public.dogdoku_race_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.place, gp.bones, gp.firsts, gp.solved, gp.dogs, gp.best_ms
    from dogdoku_race_game_players gp join dogdoku_race_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgPlace', (select round(avg(place), 1) from mine),
    'firsts', (select coalesce(sum(firsts), 0) from mine),
    'solved', (select coalesce(sum(solved), 0) from mine),
    'dogs', (select coalesce(sum(dogs), 0) from mine),
    'bones', (select coalesce(sum(bones), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.dogdoku_race_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', dogdoku_race_summary(p),
    'fastest', (select jsonb_object_agg(diff, ms) from (
        select g.diff, min(gp.best_ms) as ms from dogdoku_race_game_players gp join dogdoku_race_games g on g.id = gp.game_id
        where gp.player_id = p and gp.best_ms is not null and g.diff <> 'mix' group by g.diff) f),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from dogdoku_race_game_players me
        join dogdoku_race_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.rounds, g.diff, me.place, me.bones,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'bones', q.bones) order by q.place, q.seat)
             from dogdoku_race_game_players q where q.game_id = g.id) as table
        from dogdoku_race_game_players me join dogdoku_race_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from dogdoku_race_game_players me join dogdoku_race_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies()). Not callable from the site.
create or replace function public.dogdoku_race_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || dogdoku_race_summary(pl.id) as x
    from pinochle_players pl
    where exists (select 1 from dogdoku_race_game_players gp where gp.player_id = pl.id)
  ) s;
$$;

-- The standings people see: only you and your 👥 friends.
create or replace function public.dogdoku_race_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(dogdoku_race_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;

revoke all on function public.dogdoku_race_leaderboard_all() from public, anon, authenticated;
revoke all on function public.dogdoku_race_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.dogdoku_race_report_game(jsonb) from public, anon;
grant execute on function public.dogdoku_race_report_game(jsonb) to authenticated;
revoke all on function public.dogdoku_race_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.dogdoku_race_stats(uuid) to authenticated;
grant execute on function public.dogdoku_race_leaderboard() to anon, authenticated;
grant execute on function public.dogdoku_race_leaderboard_all(), public.dogdoku_race_summary(uuid) to service_role;
