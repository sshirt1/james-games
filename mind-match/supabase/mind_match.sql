-- Mind Match: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.mind_match_games (
  id text primary key,
  mode text not null check (mode in ('teams', 'everyone')),
  players int not null check (players between 2 and 8),
  picks int not null check (picks in (3, 5)),
  order_bonus boolean not null default false,
  end_type text not null check (end_type in ('points', 'rounds')),
  end_value int not null,
  rounds int not null,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.mind_match_game_players (
  game_id text not null references public.mind_match_games (id) on delete cascade,
  seat int not null check (seat between 0 and 7),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  team int not null,          -- teams mode: partners share a team; everyone mode: each player is their own
  score int not null,         -- final score of their team (or their own)
  place int not null check (place between 1 and 8),
  matches int not null default 0,   -- pictures they picked that matched (partner, or anyone in everyone mode)
  same_spot int not null default 0, -- matches in the same spot
  perfect int not null default 0,   -- rounds where every picture matched
  primary key (game_id, seat)
);
create index if not exists mind_match_gp_player on public.mind_match_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.mind_match_games enable row level security;
alter table public.mind_match_game_players enable row level security;
drop policy if exists mind_match_read on public.mind_match_games;
drop policy if exists mind_match_read on public.mind_match_game_players;
create policy mind_match_read on public.mind_match_games for select using (true);
create policy mind_match_read on public.mind_match_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
-- Places are worked out here from the final scores (partners share a score, so they share a place).
create or replace function public.mind_match_report_game(g jsonb)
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
  scores int[] := '{}';
  s int;
  cl int := 100000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 8 then raise exception 'Need 2 to 8 players.'; end if;
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
    scores := scores || least(greatest(coalesce((p ->> 'score')::int, 0), 0), 10000);
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from mind_match_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into mind_match_games (id, mode, players, picks, order_bonus, end_type, end_value, rounds, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'teams' then 'teams' else 'everyone' end,
    n,
    case when (g ->> 'picks') = '3' then 3 else 5 end,
    coalesce((g ->> 'orderBonus')::boolean, false),
    case when g ->> 'endType' = 'rounds' then 'rounds' else 'points' end,
    least(greatest(coalesce((g ->> 'endValue')::int, 15), 1), 1000),
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), 1000),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    s := scores[i + 1];
    insert into mind_match_game_players (game_id, seat, player_id, name, team, score, place, matches, same_spot, perfect)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      least(greatest(coalesce((p ->> 'team')::int, i), 0), 7),
      s,
      1 + (select count(distinct x) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'matches')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'sameSpot')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'perfect')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.mind_match_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.matches, gp.same_spot, gp.perfect
    from mind_match_game_players gp join mind_match_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'teamGames', (select count(*) from mine where mode = 'teams'),
    'teamWins', (select count(*) from mine where mode = 'teams' and place = 1),
    'matches', (select coalesce(sum(matches), 0) from mine),
    'sameSpot', (select coalesce(sum(same_spot), 0) from mine),
    'perfect', (select coalesce(sum(perfect), 0) from mine),
    'rounds', (select coalesce(sum(rounds), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.mind_match_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', mind_match_summary(p),
    -- partners: who you were on a team with, and how you did together
    'partners', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place = 1) as wins,
          coalesce(sum(me.matches), 0) as matches
        from mind_match_game_players me
        join mind_match_games g on g.id = me.game_id and g.mode = 'teams'
        join mind_match_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team = me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'team', q.team, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from mind_match_game_players q where q.game_id = g.id) as table
        from mind_match_game_players me join mind_match_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.mind_match_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || mind_match_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from mind_match_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.mind_match_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(mind_match_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.mind_match_leaderboard_all() from public, anon, authenticated;

revoke all on function public.mind_match_report_game(jsonb) from public, anon;
grant execute on function public.mind_match_report_game(jsonb) to authenticated;
revoke all on function public.mind_match_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.mind_match_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.mind_match_stats(uuid) to authenticated;
grant execute on function public.mind_match_leaderboard() to anon, authenticated;
