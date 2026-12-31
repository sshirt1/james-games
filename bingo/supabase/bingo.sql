-- Bingo: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again so Bingo gets its medals.
--
-- The rooms themselves need nothing here: they use Supabase Realtime broadcast, which works with the
-- publishable key and stores nothing. Only signed-in players' results are saved (guests are not).

-- ---------------------------------------------------------------- tables
create table if not exists public.bingo_games (
  id text primary key,
  players int not null check (players between 0 and 5000), -- everyone who had cards, guests too
  rounds int not null check (rounds between 1 and 1000),
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.bingo_game_players (
  game_id text not null references public.bingo_games (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  name text not null,
  rounds int not null default 0,     -- rounds they played
  firsts int not null default 0,     -- rounds they won (1st place)
  bingos int not null default 0,     -- rounds they placed in (1st, 2nd, 3rd…)
  blackouts int not null default 0,  -- places in blackout rounds
  primary key (game_id, player_id)
);
create index if not exists bingo_gp_player on public.bingo_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.bingo_games enable row level security;
alter table public.bingo_game_players enable row level security;
drop policy if exists bingo_read on public.bingo_games;
drop policy if exists bingo_read on public.bingo_game_players;
create policy bingo_read on public.bingo_games for select using (true);
create policy bingo_read on public.bingo_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- g = { id, rounds, players, startedAt, accounts: [{ userId, name, rounds, firsts, bingos, blackouts }] }
-- Any signed-in player in the game may report it; the first report wins.
create or replace function public.bingo_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'accounts', '[]'));
  rounds int := least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), 1000);
  p jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
  cl int;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if rounds < 1 then raise exception 'Bad game: no rounds.'; end if;
  if n not between 1 and 5000 then raise exception 'Bad game: no players.'; end if;
  for i in 0..n - 1 loop
    pid := nullif(g -> 'accounts' -> i ->> 'userId', '')::uuid;
    if pid is null or not exists (select 1 from pinochle_players where id = pid) then raise exception 'Unknown player account.'; end if;
    if pid = me then found_me := true; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from bingo_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into bingo_games (id, players, rounds, started_at, reported_by)
  values (gid, least(greatest(coalesce((g ->> 'players')::int, n), 0), 5000), rounds,
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end, me);

  for i in 0..n - 1 loop
    p := g -> 'accounts' -> i;
    cl := least(greatest(coalesce((p ->> 'rounds')::int, rounds), 0), rounds);
    insert into bingo_game_players (game_id, player_id, name, rounds, firsts, bingos, blackouts)
    values (gid, (p ->> 'userId')::uuid, left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Player'), 24), cl,
      least(greatest(coalesce((p ->> 'firsts')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'bingos')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'blackouts')::int, 0), 0), cl))
    on conflict do nothing;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- "wins" are rounds won (1st place), so the Leaderboard and medals can use them like every other game.
create or replace function public.bingo_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.ended_at, gp.rounds, gp.firsts, gp.bingos, gp.blackouts
    from bingo_game_players gp join bingo_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'rounds', (select coalesce(sum(rounds), 0) from mine),
    'wins', (select coalesce(sum(firsts), 0) from mine),
    'winPct', (select round(100.0 * sum(firsts) / nullif(sum(rounds), 0), 1) from mine),
    'bingos', (select coalesce(sum(bingos), 0) from mine),
    'blackouts', (select coalesce(sum(blackouts), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.bingo_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', bingo_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.rounds, me.firsts, me.bingos
        from bingo_game_players me join bingo_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.bingo_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bingos')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || bingo_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from bingo_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.bingo_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(bingo_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.bingo_leaderboard_all() from public, anon, authenticated;
revoke all on function public.bingo_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

revoke all on function public.bingo_report_game(jsonb) from public, anon;
grant execute on function public.bingo_report_game(jsonb) to authenticated;
revoke all on function public.bingo_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.bingo_stats(uuid) to authenticated;
grant execute on function public.bingo_leaderboard() to anon, authenticated;
