-- Capture the Flag: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.capture_the_flag_games (
  id text primary key,
  mode text not null check (mode in ('duel', 'team')),       -- 1 vs 1, or Team Battle (4 on two boards)
  size text not null check (size in ('classic', 'quick')),   -- 10×10 or 8×8
  players int not null check (players in (2, 4)),
  people int not null check (people between 1 and 4),        -- people (not computers) playing
  online boolean not null default false,
  moves int not null default 0,
  how text,                       -- flag / flags / stuck / resign
  winner_team int,                -- 0 = Red, 1 = Blue, null = draw
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.capture_the_flag_game_players (
  game_id text not null references public.capture_the_flag_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  level text,                       -- easy / smart for computers
  team int not null check (team in (0, 1)),
  won boolean not null default false,
  knockouts int not null default 0, -- enemy pieces they knocked out
  lost int not null default 0,      -- their own pieces knocked out
  flags int not null default 0,     -- flags they captured
  drops int not null default 0,     -- pieces they dropped in Team Battle
  primary key (game_id, seat)
);
create index if not exists capture_the_flag_gp_player on public.capture_the_flag_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.capture_the_flag_games enable row level security;
alter table public.capture_the_flag_game_players enable row level security;
drop policy if exists capture_the_flag_read on public.capture_the_flag_games;
drop policy if exists capture_the_flag_read on public.capture_the_flag_game_players;
create policy capture_the_flag_read on public.capture_the_flag_games for select using (true);
create policy capture_the_flag_read on public.capture_the_flag_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who played may report it; the first report wins.
create or replace function public.capture_the_flag_report_game(g jsonb)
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
  win int := case when g ->> 'winner' in ('0', '1') then (g ->> 'winner')::int end;
  t int;
  cl int := 100000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not in (2, 4) then raise exception 'Need 2 or 4 players.'; end if;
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
  if exists (select 1 from capture_the_flag_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into capture_the_flag_games (id, mode, size, players, people, online, moves, how, winner_team, started_at, reported_by)
  values (gid,
    case when n = 4 then 'team' else 'duel' end,
    case when g ->> 'size' = 'quick' then 'quick' else 'classic' end,
    n, people,
    coalesce((g ->> 'online')::boolean, false),
    least(greatest(coalesce((g ->> 'moves')::int, 0), 0), cl),
    case when g ->> 'how' in ('flag', 'flags', 'stuck', 'resign') then g ->> 'how' end,
    win,
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    -- Teams follow the seats: 1 vs 1 is seat 0 (Red) vs seat 1 (Blue); Team Battle is seats 0+3 (Red) vs 1+2 (Blue).
    t := case when n = 4 then (case when i in (0, 3) then 0 else 1 end) else i end;
    insert into capture_the_flag_game_players (game_id, seat, player_id, name, is_bot, level, team, won, knockouts, lost, flags, drops)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false),
      case when p ->> 'level' in ('easy', 'smart') then p ->> 'level' end,
      t, win is not null and t = win,
      least(greatest(coalesce((p ->> 'knockouts')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'lost')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'flags')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'drops')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.capture_the_flag_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.won, gp.knockouts, gp.lost, gp.flags, gp.drops
    from capture_the_flag_game_players gp join capture_the_flag_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where won),
    'winPct', (select round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) from mine),
    'teamGames', (select count(*) from mine where mode = 'team'),
    'teamWins', (select count(*) from mine where mode = 'team' and won),
    'peopleGames', (select count(*) from mine where people >= 2),
    'peopleWins', (select count(*) from mine where people >= 2 and won),
    'knockouts', (select coalesce(sum(knockouts), 0) from mine),
    'lost', (select coalesce(sum(lost), 0) from mine),
    'flags', (select coalesce(sum(flags), 0) from mine),
    'drops', (select coalesce(sum(drops), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.capture_the_flag_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', capture_the_flag_summary(p),
    -- against each other signed-in person on the other side: wins and losses
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.won) as won,
          count(*) filter (where o.won) as lost
        from capture_the_flag_game_players me
        join capture_the_flag_game_players o on o.game_id = me.game_id and o.team <> me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    -- Team Battle partners
    'partners', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.won) as won
        from capture_the_flag_game_players me
        join capture_the_flag_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team = me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.size, g.ended_at, g.how, me.won, me.knockouts, me.flags,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'team', q.team, 'won', q.won) order by q.seat)
             from capture_the_flag_game_players q where q.game_id = g.id) as table
        from capture_the_flag_game_players me join capture_the_flag_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.capture_the_flag_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || capture_the_flag_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from capture_the_flag_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.capture_the_flag_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(capture_the_flag_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.capture_the_flag_leaderboard_all() from public, anon, authenticated;

revoke all on function public.capture_the_flag_report_game(jsonb) from public, anon;
grant execute on function public.capture_the_flag_report_game(jsonb) to authenticated;
revoke all on function public.capture_the_flag_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.capture_the_flag_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.capture_the_flag_stats(uuid) to authenticated;
grant execute on function public.capture_the_flag_leaderboard() to anon, authenticated;
