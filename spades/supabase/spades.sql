-- Spades: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project.
-- Run this whole file once, then stats/supabase/medals.sql again (for the medals).
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.spades_games (
  id text primary key,
  mode text not null check (mode in ('offline', 'online')),
  people int not null check (people between 1 and 4),      -- people (not computers) at the table
  rounds int not null,
  end_at int,              -- the game ended when a score reached this
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.spades_game_players (
  game_id text not null references public.spades_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  level text,                       -- easy / medium / hard for computers
  score int not null,               -- final score (the team score; higher is better)
  place int not null check (place between 1 and 4),
  tricks int not null default 0,
  made int not null default 0,      -- Spades: rounds the team made its bid
  nils int not null default 0,      -- Spades: nil bids made
  niltries int not null default 0,
  moons int not null default 0,     -- Hearts: times they shot the moon
  queens int not null default 0,    -- Hearts: times they took the queen of spades
  clean int not null default 0,     -- Hearts: rounds with no points
  primary key (game_id, seat)
);
create index if not exists spades_gp_player on public.spades_game_players (player_id);

-- Like the other games: stats are readable; nobody writes the tables directly (only through the function below).
alter table public.spades_games enable row level security;
alter table public.spades_game_players enable row level security;
drop policy if exists spades_read on public.spades_games;
drop policy if exists spades_read on public.spades_game_players;
create policy spades_read on public.spades_games for select using (true);
create policy spades_read on public.spades_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
create or replace function public.spades_report_game(g jsonb)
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
  if n <> 4 then raise exception 'Need 4 players.'; end if;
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
  if exists (select 1 from spades_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into spades_games (id, mode, people, rounds, end_at, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'online' then 'online' else 'offline' end,
    people,
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), small),
    least(greatest(coalesce((g -> 'opts' ->> 'end')::int, 0), 0), small),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into spades_game_players (game_id, seat, player_id, name, is_bot, level, score, place, tricks, made, nils, niltries, moons, queens, clean)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false),
      case when p ->> 'level' in ('easy', 'medium', 'hard') then p ->> 'level' end,
      least(greatest(coalesce((p ->> 'score')::int, 0), -2000), 2000),
      least(greatest(coalesce((p ->> 'place')::int, n), 1), n),
      least(greatest(coalesce((p ->> 'tricks')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'made')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'nils')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'nilTries')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'moons')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'queens')::int, 0), 0), small),
      least(greatest(coalesce((p ->> 'clean')::int, 0), 0), small));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.spades_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.tricks, gp.made, gp.nils, gp.niltries, gp.moons, gp.queens, gp.clean
    from spades_game_players gp join spades_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgPlace', (select round(avg(place), 1) from mine),
    'bestScore', (select max(score) from mine),
    'tricks', (select coalesce(sum(tricks), 0) from mine),
    'made', (select coalesce(sum(made), 0) from mine),
    'nils', (select coalesce(sum(nils), 0) from mine),
    'nilTries', (select coalesce(sum(niltries), 0) from mine),
    'moons', (select coalesce(sum(moons), 0) from mine),
    'queens', (select coalesce(sum(queens), 0) from mine),
    'clean', (select coalesce(sum(clean), 0) from mine),
    'peopleGames', (select count(*) from mine where people >= 2),
    'peopleWins', (select count(*) from mine where people >= 2 and place = 1),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.spades_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', spades_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from spades_game_players me
        join spades_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.people, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from spades_game_players q where q.game_id = g.id) as table
        from spades_game_players me join spades_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from spades_game_players me join spades_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.spades_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || spades_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from spades_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.spades_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(spades_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.spades_leaderboard_all() from public, anon, authenticated;

revoke all on function public.spades_report_game(jsonb) from public, anon;
grant execute on function public.spades_report_game(jsonb) to authenticated;
revoke all on function public.spades_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.spades_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.spades_stats(uuid) to authenticated;
grant execute on function public.spades_leaderboard() to anon, authenticated;
