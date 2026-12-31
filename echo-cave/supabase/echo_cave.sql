-- Echo Cave: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again so Echo Cave's medals switch on.

-- ---------------------------------------------------------------- tables
create table if not exists public.echo_cave_games (
  id text primary key,
  gems int not null,                    -- 💎 the crew ended with
  goal int not null,                    -- 💎 they needed
  won boolean not null,                 -- everyone wins or loses together
  players int not null check (players between 2 and 16),
  rounds int not null,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.echo_cave_game_players (
  game_id text not null references public.echo_cave_games (id) on delete cascade,
  seat int not null check (seat between 0 and 15),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  explored int not null default 0,      -- rounds they were the explorer
  found int not null default 0,         -- words they guessed right
  clues int not null default 0,         -- clues they gave
  heard int not null default 0,         -- clues of theirs the explorer got to hear
  helped int not null default 0,        -- found words where one of their clues was heard
  primary key (game_id, seat)
);
create index if not exists echo_cave_gp_player on public.echo_cave_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.echo_cave_games enable row level security;
alter table public.echo_cave_game_players enable row level security;
drop policy if exists echo_cave_read on public.echo_cave_games;
drop policy if exists echo_cave_read on public.echo_cave_game_players;
create policy echo_cave_read on public.echo_cave_games for select using (true);
create policy echo_cave_read on public.echo_cave_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who played may report it; the first report wins.
create or replace function public.echo_cave_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  ggems int := least(greatest(coalesce((g ->> 'gems')::int, 0), 0), 10000);
  ggoal int := least(greatest(coalesce((g ->> 'goal')::int, 1), 1), 10000);
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  p jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
  cl int := 100000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 16 then raise exception 'Need 2 to 16 players.'; end if;
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from echo_cave_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into echo_cave_games (id, gems, goal, won, players, rounds, started_at, reported_by)
  values (gid, ggems, ggoal, ggems >= ggoal, n,
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), 1000),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into echo_cave_game_players (game_id, seat, player_id, name, explored, found, clues, heard, helped)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      least(greatest(coalesce((p ->> 'explored')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'found')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'clues')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'heard')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'helped')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- A win is getting out of the cave (the whole crew wins together).
create or replace function public.echo_cave_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.explored, gp.found, gp.clues, gp.heard, gp.helped
    from echo_cave_game_players gp join echo_cave_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where won),
    'winPct', (select round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) from mine),
    'explored', (select coalesce(sum(explored), 0) from mine),
    'found', (select coalesce(sum(found), 0) from mine),
    'clues', (select coalesce(sum(clues), 0) from mine),
    'heardPct', (select round(100.0 * sum(heard) / nullif(sum(clues), 0), 0) from mine),
    'helped', (select coalesce(sum(helped), 0) from mine),
    'bestGems', (select max(gems) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.echo_cave_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', echo_cave_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.gems, g.goal, g.won, g.players, g.rounds,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end) order by q.seat)
             from echo_cave_game_players q where q.game_id = g.id) as table
        from echo_cave_game_players me join echo_cave_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.echo_cave_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'helped')::int desc, (x ->> 'found')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || echo_cave_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from echo_cave_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.echo_cave_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(echo_cave_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.echo_cave_leaderboard_all() from public, anon, authenticated;

revoke all on function public.echo_cave_report_game(jsonb) from public, anon;
grant execute on function public.echo_cave_report_game(jsonb) to authenticated;
revoke all on function public.echo_cave_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.echo_cave_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.echo_cave_stats(uuid) to authenticated;
grant execute on function public.echo_cave_leaderboard() to anon, authenticated;
