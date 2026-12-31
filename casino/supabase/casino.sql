-- Casino: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.casino_games (
  id text primary key,
  mode text not null check (mode in ('offline', 'online')),
  players int not null check (players between 2 and 4),
  people int not null check (people between 1 and 4),      -- people (not computers) at the table
  hands int not null,
  target int not null,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.casino_game_players (
  game_id text not null references public.casino_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  level text,                 -- computer level: easy, medium or hard
  team int not null,          -- with 4 players, partners share a team (0 or 1)
  score int not null,         -- final score of their side
  place int not null check (place between 1 and 4),
  cards int not null default 0,   -- cards this player took (over the whole game)
  spades int not null default 0,
  aces int not null default 0,
  big int not null default 0,     -- 10♦ taken
  little int not null default 0,  -- 2♠ taken
  takes int not null default 0,
  builds int not null default 0,
  primary key (game_id, seat)
);
create index if not exists casino_gp_player on public.casino_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.casino_games enable row level security;
alter table public.casino_game_players enable row level security;
drop policy if exists casino_read on public.casino_games;
drop policy if exists casino_read on public.casino_game_players;
create policy casino_read on public.casino_games for select using (true);
create policy casino_read on public.casino_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
-- Places are worked out here from the final scores (partners share a score, so they share a place).
create or replace function public.casino_report_game(g jsonb)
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
  scores int[] := '{}';
  s int;
  cl int := 100000;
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
    scores := scores || least(greatest(coalesce((p ->> 'score')::int, 0), 0), 1000);
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if people < 1 then raise exception 'Nobody played.'; end if;
  if exists (select 1 from casino_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into casino_games (id, mode, players, people, hands, target, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'online' then 'online' else 'offline' end,
    n, people,
    least(greatest(coalesce((g ->> 'hands')::int, 0), 0), 100),
    least(greatest(coalesce((g ->> 'target')::int, 21), 1), 100),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    s := scores[i + 1];
    insert into casino_game_players (game_id, seat, player_id, name, is_bot, level, team, score, place,
      cards, spades, aces, big, little, takes, builds)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false),
      case when p ->> 'level' in ('easy', 'medium', 'hard') then p ->> 'level' end,
      least(greatest(coalesce((p ->> 'team')::int, i), 0), 3),
      s,
      1 + (select count(distinct x) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'cards')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'spades')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'aces')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'big')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'little')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'takes')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'builds')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.casino_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.cards, gp.spades, gp.aces, gp.big, gp.little, gp.builds
    from casino_game_players gp join casino_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgScore', (select round(avg(score), 1) from mine),
    'cards', (select coalesce(sum(cards), 0) from mine),
    'spades', (select coalesce(sum(spades), 0) from mine),
    'aces', (select coalesce(sum(aces), 0) from mine),
    'big', (select coalesce(sum(big), 0) from mine),
    'little', (select coalesce(sum(little), 0) from mine),
    'builds', (select coalesce(sum(builds), 0) from mine),
    'peopleGames', (select count(*) from mine where people >= 2),
    'peopleWins', (select count(*) from mine where people >= 2 and place = 1),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.casino_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', casino_summary(p),
    -- against each other signed-in person (not your partner): who finished ahead
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from casino_game_players me
        join casino_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team <> me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from casino_game_players q where q.game_id = g.id) as table
        from casino_game_players me join casino_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.casino_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || casino_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from casino_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.casino_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(casino_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.casino_leaderboard_all() from public, anon, authenticated;

revoke all on function public.casino_report_game(jsonb) from public, anon;
grant execute on function public.casino_report_game(jsonb) to authenticated;
revoke all on function public.casino_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.casino_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.casino_stats(uuid) to authenticated;
grant execute on function public.casino_leaderboard() to anon, authenticated;
