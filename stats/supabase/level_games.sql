-- 🔐 Cryptograms and 🧮 Calc Quest: their Leaderboards and medals, and the results of their live races.
-- Needs the accounts (pinochle.sql), jg_can_see / jg_hidden_from_me, small_saves.sql, async_games.sql and medals.sql.
-- Run the whole file, then medals.sql (the medals and the races' medal triggers) and bricks.sql (races pay Bricks) again. Safe to run again.
-- (Bonus Round's own is bonus-round/supabase/bonus_round.sql: its levels can be lost, so it counts tries.)

-- ---------------------------------------------------------------- levels (jg_small_saves) and 📬 challenges (jg_async_games)
-- A win is a level solved or a challenge won; a game is a level solved or a challenge finished. `sure` is how many of both were
-- levels: those can't be lost, so win rates leave them out (stats/index.html and jg_trophies()).
create or replace function public.jg_level_board(p_save text, p_duel text) returns jsonb
language sql stable security definer set search_path = public as $$
  with lv as (
    select s.owner as id, count(*) as level, sum(x.st) as stars, count(*) filter (where x.st = 3) as perfects
    from jg_small_saves s, lateral jsonb_each(case when jsonb_typeof(s.data -> 'done') = 'object' then s.data -> 'done' else '{}'::jsonb end) d,
      lateral (select case when d.value ->> 's' in ('1', '2', '3') then (d.value ->> 's')::int else 1 end as st) x
    where s.game = p_save and d.key ~ '^\d{1,4}$' group by s.owner),
  du as (
    select u.id, count(*) as duels, count(*) filter (where cardinality(g.winners) = 1 and g.winners[1] = u.id) as won
    from jg_async_games g, unnest(g.players) u (id)
    where g.game = p_duel and g.status = 'done' and not g.state ? 'quit' group by u.id)
  select coalesce(jsonb_agg(x order by (x ->> 'level')::int desc, (x ->> 'stars')::int desc, x ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name,
      'games', coalesce(lv.level, 0) + coalesce(du.duels, 0), 'wins', coalesce(lv.level, 0) + coalesce(du.won, 0), 'sure', coalesce(lv.level, 0),
      'level', coalesce(lv.level, 0), 'stars', coalesce(lv.stars, 0), 'perfects', coalesce(lv.perfects, 0),
      'duels', coalesce(du.duels, 0), 'duelWins', coalesce(du.won, 0)) as x
    from pinochle_players pl left join lv on lv.id = pl.id left join du on du.id = pl.id
    where coalesce(lv.level, 0) + coalesce(du.duels, 0) > 0
  ) s;
$$;
-- Every player: medals, trophies and groups read these. Not callable from the site.
create or replace function public.cryptograms_leaderboard_all() returns jsonb language sql stable security definer set search_path = public as $$ select jg_level_board('cryptograms', 'cryptograms') $$;
create or replace function public.calc_quest_leaderboard_all() returns jsonb language sql stable security definer set search_path = public as $$ select jg_level_board('calc_quest', 'calc-quest') $$;
-- The standings people see: only you and your 👥 friends.
create or replace function public.cryptograms_leaderboard() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(cryptograms_leaderboard_all()) with ordinality as t(x, n) where jg_can_see((x ->> 'id')::uuid) $$;
create or replace function public.calc_quest_leaderboard() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(calc_quest_leaderboard_all()) with ordinality as t(x, n) where jg_can_see((x ->> 'id')::uuid) $$;
revoke all on function public.jg_level_board(text, text), public.cryptograms_leaderboard_all(), public.calc_quest_leaderboard_all() from public, anon, authenticated;
grant execute on function public.cryptograms_leaderboard(), public.calc_quest_leaderboard() to anon, authenticated;

-- Medals as soon as a level is saved or a challenge ends. (A medal problem never stops a save.)
create or replace function public.jg_level_medals() returns trigger language plpgsql security definer set search_path = public as $$
declare p uuid; g text := case when new.game like 'calc%' then 'calcquest' else 'cryptograms' end;
begin
  begin
    if tg_table_name = 'jg_small_saves' then
      if tg_op = 'UPDATE' and new.data -> 'done' is not distinct from old.data -> 'done' then return null; end if;
      perform jg_award_medals(new.owner, g);
    else
      foreach p in array new.players loop perform jg_award_medals(p, g); end loop;
    end if;
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function public.jg_level_medals() from public, anon, authenticated;
drop trigger if exists jg_level_medals on public.jg_small_saves;
create trigger jg_level_medals after insert or update on public.jg_small_saves for each row when (new.game in ('cryptograms', 'calc_quest')) execute function public.jg_level_medals();
drop trigger if exists jg_level_medals on public.jg_async_games;
create trigger jg_level_medals after update of status on public.jg_async_games for each row when (new.game in ('cryptograms', 'calc-quest') and new.status = 'done') execute function public.jg_level_medals();

-- ================================================================ 🏁 Cryptogram Race and Calc Quest Race
-- The same tables and functions twice: XX_race_… becomes cryptograms_race_… and calc_quest_race_… (like Bonus Round Race's).
do $do$ declare p text; begin foreach p in array array['cryptograms', 'calc_quest'] loop execute replace($xx$
-- ---------------------------------------------------------------- tables
create table if not exists public.XX_race_games (
  id text primary key,
  players int not null check (players between 2 and 16),
  rounds int not null check (rounds between 1 and 20),      -- rounds raced
  diff text not null check (diff in ('easy', 'medium', 'hard', 'mix')),
  seconds int not null default 0,                           -- time for each round (0 = no limit)
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.XX_race_game_players (
  game_id text not null references public.XX_race_games (id) on delete cascade,
  seat int not null check (seat between 0 and 15),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  place int not null check (place between 1 and 16),
  stars int not null default 0,     -- points: 3 for solving a puzzle first, 2 second, 1 for any other solve
  firsts int not null default 0,    -- puzzles they solved first
  solved int not null default 0,    -- puzzles they solved
  best_ms int,                      -- their fastest solve in this game (milliseconds)
  primary key (game_id, seat)
);
create index if not exists XX_race_gp_player on public.XX_race_game_players (player_id);

-- Nobody reads or writes the tables directly: only through the functions below (friends-only standings).
alter table public.XX_race_games enable row level security;
alter table public.XX_race_game_players enable row level security;
revoke all on public.XX_race_games from anon, authenticated;
revoke all on public.XX_race_game_players from anon, authenticated;
grant select, insert, update, delete on public.XX_race_games to service_role;
grant select, insert, update, delete on public.XX_race_game_players to service_role;

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who was in the game may report it; the first report wins. (Up to 16: people can join late and leave.)
create or replace function public.XX_race_report_game(g jsonb)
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
  if n not between 2 and 16 then raise exception 'Need 2 to 16 players.'; end if;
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
  if exists (select 1 from XX_race_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into XX_race_games (id, players, rounds, diff, seconds, started_at, reported_by)
  values (gid, n, r,
    case when g ->> 'diff' in ('easy', 'medium', 'hard', 'mix') then g ->> 'diff' else 'easy' end,
    least(greatest(coalesce((g ->> 'time')::int, 0), 0), 3600),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into XX_race_game_players (game_id, seat, player_id, name, place, stars, firsts, solved, best_ms)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      least(greatest(coalesce((p ->> 'place')::int, n), 1), n),
      least(greatest(coalesce((p ->> 'stars')::int, 0), 0), 3 * r),
      least(greatest(coalesce((p ->> 'firsts')::int, 0), 0), r),
      least(greatest(coalesce((p ->> 'solved')::int, 0), 0), r),
      case when (p ->> 'bestMs') ~ '^[0-9]+$' then least((p ->> 'bestMs')::bigint, big * 100)::int end);
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- Only numbers where bigger is better: the 🌟 trophies (jg_trophies) and medals take the biggest number of each.
create or replace function public.XX_race_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.place, gp.stars, gp.firsts, gp.solved, gp.best_ms
    from XX_race_game_players gp join XX_race_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgPlace', (select round(avg(place), 1) from mine),
    'firsts', (select coalesce(sum(firsts), 0) from mine),
    'solved', (select coalesce(sum(solved), 0) from mine),
    'stars', (select coalesce(sum(stars), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies()). Not callable from the site.
create or replace function public.XX_race_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || XX_race_summary(pl.id) as x
    from pinochle_players pl
    where exists (select 1 from XX_race_game_players gp where gp.player_id = pl.id)
  ) s;
$$;

-- The standings people see: only you and your 👥 friends.
create or replace function public.XX_race_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(XX_race_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;

revoke all on function public.XX_race_leaderboard_all() from public, anon, authenticated;
revoke all on function public.XX_race_summary(uuid) from public, anon, authenticated;  -- only used by the leaderboard
revoke all on function public.XX_race_report_game(jsonb) from public, anon;
grant execute on function public.XX_race_report_game(jsonb) to authenticated;
grant execute on function public.XX_race_leaderboard() to anon, authenticated;
grant execute on function public.XX_race_leaderboard_all(), public.XX_race_summary(uuid) to service_role;
$xx$, 'XX', p); end loop; end $do$;
