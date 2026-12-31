-- Germ Patrol: lifetime stats for signed-in players. (Guests can play too: they're saved by name only.)
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again, so Germ Patrol gets its medals.
--
-- Germ Patrol is a team game: everybody at the table wins or loses together, so a "win" is a game the team won.

-- ---------------------------------------------------------------- tables
create table if not exists public.germ_patrol_games (
  id text primary key,
  players int not null check (players between 2 and 4),
  won boolean not null,
  level text not null check (level in ('easy', 'medium', 'hard')),
  turns int not null default 0,
  cures int not null default 0 check (cures between 0 and 4),
  pops int not null default 0,
  lost_by text,            -- pops / germs / deck (null when the team won)
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.germ_patrol_game_players (
  game_id text not null references public.germ_patrol_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  role text,                        -- scrubber / brainiac / messenger / builder / driver / guard
  won boolean not null,
  level text not null,
  cleaned int not null default 0,   -- germs they cleaned
  cures int not null default 0,     -- cures they found
  labs int not null default 0,      -- labs they built
  gave int not null default 0,      -- cards they gave a teammate
  primary key (game_id, seat)
);
create index if not exists germ_patrol_gp_player on public.germ_patrol_game_players (player_id);

alter table public.germ_patrol_games enable row level security;
alter table public.germ_patrol_game_players enable row level security;
drop policy if exists germ_patrol_read on public.germ_patrol_games;
drop policy if exists germ_patrol_read on public.germ_patrol_game_players;
create policy germ_patrol_read on public.germ_patrol_games for select using (true);
create policy germ_patrol_read on public.germ_patrol_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who was on the team may report it; the first report wins.
create or replace function public.germ_patrol_report_game(g jsonb)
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
  big int := 100000;
  won boolean := coalesce((g ->> 'won')::boolean, false);
  lvl text := case when g ->> 'level' in ('easy', 'medium', 'hard') then g ->> 'level' else 'easy' end;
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
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from germ_patrol_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into germ_patrol_games (id, players, won, level, turns, cures, pops, lost_by, started_at, reported_by)
  values (gid, n, won, lvl,
    least(greatest(coalesce((g ->> 'turns')::int, 0), 0), big),
    least(greatest(coalesce((g ->> 'cures')::int, 0), 0), 4),
    least(greatest(coalesce((g ->> 'pops')::int, 0), 0), 8),
    case when not won and g ->> 'why' in ('pops', 'germs', 'deck') then g ->> 'why' end,
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into germ_patrol_game_players (game_id, seat, player_id, name, role, won, level, cleaned, cures, labs, gave)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      case when p ->> 'role' in ('scrubber', 'brainiac', 'messenger', 'builder', 'driver', 'guard') then p ->> 'role' end,
      won, lvl,
      least(greatest(coalesce((p ->> 'cleaned')::int, 0), 0), big),
      least(greatest(coalesce((p ->> 'cures')::int, 0), 0), 4),
      least(greatest(coalesce((p ->> 'labs')::int, 0), 0), big),
      least(greatest(coalesce((p ->> 'gave')::int, 0), 0), big));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.germ_patrol_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select * from germ_patrol_game_players where player_id = p)
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where won),
    'winPct', (select round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) from mine),
    'hardWins', (select count(*) from mine where won and level = 'hard'),
    'mediumWins', (select count(*) from mine where won and level = 'medium'),
    'cures', (select coalesce(sum(cures), 0) from mine),
    'cleaned', (select coalesce(sum(cleaned), 0) from mine),
    'labs', (select coalesce(sum(labs), 0) from mine),
    'gave', (select coalesce(sum(gave), 0) from mine),
    'lastPlayed', (select max(g.ended_at) from mine m join germ_patrol_games g on g.id = m.game_id)
  );
$$;

create or replace function public.germ_patrol_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', germ_patrol_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.won, g.level, g.cures, g.turns, me.role,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'role', q.role) order by q.seat)
             from germ_patrol_game_players q where q.game_id = g.id) as team
        from germ_patrol_game_players me join germ_patrol_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- [{ id, name, games, wins, winPct, hardWins, cures, cleaned, labs, gave, ... }]
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.germ_patrol_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || germ_patrol_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from germ_patrol_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.germ_patrol_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(germ_patrol_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.germ_patrol_leaderboard_all() from public, anon, authenticated;

revoke all on function public.germ_patrol_report_game(jsonb) from public, anon;
grant execute on function public.germ_patrol_report_game(jsonb) to authenticated;
revoke all on function public.germ_patrol_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.germ_patrol_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.germ_patrol_stats(uuid) to authenticated;
grant execute on function public.germ_patrol_leaderboard() to anon, authenticated;
