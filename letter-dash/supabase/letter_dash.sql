-- Letter Dash: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again, so Letter Dash gets its medals.
--
-- Letter Dash is played online (each person on their own device, so several players can be signed in)
-- or by passing one device around (then only the player marked 🔑 has an account; the others are saved
-- by name only). Any signed-in player at the table may report a finished game; the first report counts.

-- ---------------------------------------------------------------- tables
create table if not exists public.letter_dash_games (
  id text primary key,
  players int not null check (players between 2 and 8),
  rounds int not null,                 -- rounds played
  target int not null,                 -- stars needed to win
  time_limit int not null,             -- seconds per turn at the start
  letters text not null,               -- easy (20) or all (26)
  topics text not null,                -- e (easy), t (tricky) or all
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);
-- online (each on their own device) or local (one device passed around); added with online play
alter table public.letter_dash_games add column if not exists mode text not null default 'local';

create table if not exists public.letter_dash_game_players (
  game_id text not null references public.letter_dash_games (id) on delete cascade,
  seat int not null check (seat between 0 and 7),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = someone not signed in
  name text not null,
  place int not null check (place between 1 and 8),
  stars int not null default 0,        -- rounds won
  letters int not null default 0,      -- letters tapped in the whole game
  primary key (game_id, seat)
);
create index if not exists letter_dash_gp_player on public.letter_dash_game_players (player_id);

-- Playing alone: how many letters before the time ran out.
create table if not exists public.letter_dash_solo (
  id text primary key,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  score int not null,
  time_limit int not null,
  letters text not null,
  topics text not null,
  ended_at timestamptz not null default now()
);
create index if not exists letter_dash_solo_player on public.letter_dash_solo (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the functions below).
alter table public.letter_dash_games enable row level security;
alter table public.letter_dash_game_players enable row level security;
alter table public.letter_dash_solo enable row level security;
drop policy if exists letter_dash_read on public.letter_dash_games;
drop policy if exists letter_dash_read on public.letter_dash_game_players;
drop policy if exists letter_dash_read on public.letter_dash_solo;
create policy letter_dash_read on public.letter_dash_games for select using (true);
create policy letter_dash_read on public.letter_dash_game_players for select using (true);
create policy letter_dash_read on public.letter_dash_solo for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- The signed-in player must be at the table (their seat has their userId). Other seats can be other
-- family accounts (online play) or have no account.
create or replace function public.letter_dash_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  p jsonb;
  i int;
  pid uuid;
  found_me int := 0;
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
    if pid = me then found_me := found_me + 1; end if;
  end loop;
  if found_me < 1 then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from letter_dash_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into letter_dash_games (id, mode, players, rounds, target, time_limit, letters, topics, started_at, reported_by)
  values (gid, case when g ->> 'mode' = 'online' then 'online' else 'local' end, n,
    least(greatest(coalesce((g ->> 'rounds')::int, 1), 1), 100),
    least(greatest(coalesce((g ->> 'target')::int, 3), 1), 5),
    least(greatest(coalesce((g ->> 'time')::int, 10), 3), 30),
    case when g ->> 'letters' = 'all' then 'all' else 'easy' end,
    case when g ->> 'topics' in ('e', 't', 'all') then g ->> 'topics' else 'e' end,
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    insert into letter_dash_game_players (game_id, seat, player_id, name, place, stars, letters)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Player ' || (i + 1)), 24),
      least(greatest(coalesce((p ->> 'place')::int, n), 1), n),
      least(greatest(coalesce((p ->> 'stars')::int, 0), 0), 5),
      least(greatest(coalesce((p ->> 'letters')::int, 0), 0), 5000));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.letter_dash_report_solo(r jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  rid text := r ->> 'id';
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if rid is null or rid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  insert into letter_dash_solo (id, player_id, score, time_limit, letters, topics)
  values (rid, me,
    least(greatest(coalesce((r ->> 'score')::int, 0), 0), 2000),
    least(greatest(coalesce((r ->> 'time')::int, 10), 3), 30),
    case when r ->> 'letters' = 'all' then 'all' else 'easy' end,
    case when r ->> 'topics' in ('e', 't', 'all') then r ->> 'topics' else 'e' end)
  on conflict (id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- games / wins count games with other people; solo games have their own numbers.
create or replace function public.letter_dash_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.place, gp.stars, gp.letters as tapped
    from letter_dash_game_players gp join letter_dash_games g on g.id = gp.game_id
    where gp.player_id = p
  ), solo as (select * from letter_dash_solo where player_id = p)
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'rounds', (select coalesce(sum(stars), 0) from mine),
    'letters', (select coalesce(sum(tapped), 0) from mine) + (select coalesce(sum(score), 0) from solo),
    'soloGames', (select count(*) from solo),
    'bestSolo', (select coalesce(max(score), 0) from solo),
    'lastPlayed', greatest((select max(ended_at) from mine), (select max(ended_at) from solo))
  );
$$;

create or replace function public.letter_dash_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', letter_dash_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, me.place, me.stars,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'stars', q.stars) order by q.place, q.seat)
             from letter_dash_game_players q where q.game_id = g.id) as table
        from letter_dash_game_players me join letter_dash_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 10
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.letter_dash_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestSolo')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || letter_dash_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from letter_dash_game_players gp where gp.player_id = pl.id)
       or exists (select 1 from letter_dash_solo s where s.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.letter_dash_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(letter_dash_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.letter_dash_leaderboard_all() from public, anon, authenticated;

revoke all on function public.letter_dash_report_game(jsonb) from public, anon;
revoke all on function public.letter_dash_report_solo(jsonb) from public, anon;
grant execute on function public.letter_dash_report_game(jsonb) to authenticated;
grant execute on function public.letter_dash_report_solo(jsonb) to authenticated;
revoke all on function public.letter_dash_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.letter_dash_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.letter_dash_stats(uuid) to authenticated;
grant execute on function public.letter_dash_leaderboard() to anon, authenticated;
