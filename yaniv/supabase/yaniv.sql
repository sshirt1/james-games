-- Yaniv: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.yaniv_games (
  id text primary key,
  mode text not null check (mode in ('offline', 'online')),
  players int not null check (players between 2 and 4),
  people int not null check (people between 1 and 4),      -- people (not computers) at the table
  rounds int not null,
  call_limit int,          -- Yaniv at this many points or less
  assaf_penalty int,
  out_over int,            -- out when your score goes over this
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.yaniv_game_players (
  game_id text not null references public.yaniv_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  level text,                       -- easy / medium / hard for computers
  score int not null,               -- final score (lower is better)
  place int not null check (place between 1 and 4),
  rounds_won int not null default 0,
  yanivs int not null default 0,    -- times they called Yaniv
  assafs int not null default 0,    -- times they caught someone
  assafed int not null default 0,   -- times they got caught
  halved int not null default 0,    -- times their score was cut in half
  primary key (game_id, seat)
);
create index if not exists yaniv_gp_player on public.yaniv_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.yaniv_games enable row level security;
alter table public.yaniv_game_players enable row level security;
drop policy if exists yaniv_read on public.yaniv_games;
drop policy if exists yaniv_read on public.yaniv_game_players;
create policy yaniv_read on public.yaniv_games for select using (true);
create policy yaniv_read on public.yaniv_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
create or replace function public.yaniv_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  p jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
  people int := 0;
  small int := 1000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 4 then raise exception 'Need 2 to 4 players.'; end if;
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
    if not coalesce((p ->> 'isBot')::boolean, false) then people := people + 1; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if people < 1 then raise exception 'Nobody played.'; end if;
  if exists (select 1 from yaniv_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into yaniv_games (id, mode, players, people, rounds, call_limit, assaf_penalty, out_over, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'online' then 'online' else 'offline' end,
    n, people,
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), small),
    least(greatest(coalesce((g -> 'opts' ->> 'limit')::int, 7), 0), 50),
    least(greatest(coalesce((g -> 'opts' ->> 'assaf')::int, 30), 0), 100),
    least(greatest(coalesce((g -> 'opts' ->> 'out')::int, 200), 0), small),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into yaniv_game_players (game_id, seat, player_id, name, is_bot, level, score, place, rounds_won, yanivs, assafs, assafed, halved)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false),
      case when p ->> 'level' in ('easy', 'medium', 'hard') then p ->> 'level' end,
      least(greatest(coalesce((p ->> 'score')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'place')::int, n), 1), n),
      least(greatest(coalesce((p ->> 'roundsWon')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'yanivs')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'assafs')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'assafed')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'halved')::int, 0), 0), small));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.yaniv_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.rounds_won, gp.yanivs, gp.assafs, gp.assafed, gp.halved
    from yaniv_game_players gp join yaniv_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgPlace', (select round(avg(place), 1) from mine),
    'roundsWon', (select coalesce(sum(rounds_won), 0) from mine),
    'yanivs', (select coalesce(sum(yanivs), 0) from mine),
    'assafs', (select coalesce(sum(assafs), 0) from mine),
    'assafed', (select coalesce(sum(assafed), 0) from mine),
    'halved', (select coalesce(sum(halved), 0) from mine),
    'peopleGames', (select count(*) from mine where people >= 2),
    'peopleWins', (select count(*) from mine where people >= 2 and place = 1),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.yaniv_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', yaniv_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from yaniv_game_players me
        join yaniv_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from yaniv_game_players q where q.game_id = g.id) as table
        from yaniv_game_players me join yaniv_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from yaniv_game_players me join yaniv_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.yaniv_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || yaniv_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from yaniv_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.yaniv_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(yaniv_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.yaniv_leaderboard_all() from public, anon, authenticated;

revoke all on function public.yaniv_report_game(jsonb) from public, anon;
grant execute on function public.yaniv_report_game(jsonb) to authenticated;
revoke all on function public.yaniv_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.yaniv_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.yaniv_stats(uuid) to authenticated;
grant execute on function public.yaniv_leaderboard() to anon, authenticated;
