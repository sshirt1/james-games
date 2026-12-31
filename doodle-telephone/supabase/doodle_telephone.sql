-- Doodle Telephone: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again, so Doodle Telephone's medals are awarded too.

-- ---------------------------------------------------------------- tables
create table if not exists public.doodle_telephone_games (
  id text primary key,
  players int not null check (players between 3 and 16),
  chains int not null,
  scored boolean not null default true,   -- false: the host turned every kind of point off (just for laughs)
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.doodle_telephone_game_players (
  game_id text not null references public.doodle_telephone_games (id) on delete cascade,
  seat int not null check (seat between 0 and 15),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  score int not null,
  place int not null check (place between 1 and 16),
  matches int not null default 0,         -- their guesses that matched the drawing
  draw_got int not null default 0,        -- their drawings that were guessed right
  favs int not null default 0,            -- favorite-drawing votes they got
  homes int not null default 0,           -- their chains that came back home (last guess = start word)
  perfect int not null default 0,         -- perfect chains they were in
  primary key (game_id, seat)
);
create index if not exists doodle_telephone_gp_player on public.doodle_telephone_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.doodle_telephone_games enable row level security;
alter table public.doodle_telephone_game_players enable row level security;
drop policy if exists doodle_telephone_read on public.doodle_telephone_games;
drop policy if exists doodle_telephone_read on public.doodle_telephone_game_players;
create policy doodle_telephone_read on public.doodle_telephone_games for select using (true);
create policy doodle_telephone_read on public.doodle_telephone_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who was in the game may report it; the first report wins.
-- Places are worked out here from the final scores. A game with no points counts as played, not won.
create or replace function public.doodle_telephone_report_game(g jsonb)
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
  cl int := 10000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 3 and 16 then raise exception 'Need 3 to 16 players.'; end if;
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
  if exists (select 1 from doodle_telephone_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into doodle_telephone_games (id, players, chains, scored, started_at, reported_by)
  values (gid, n,
    least(greatest(coalesce((g ->> 'chains')::int, n), 0), 16),
    coalesce((g ->> 'scored')::boolean, true),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    s := scores[i + 1];
    insert into doodle_telephone_game_players (game_id, seat, player_id, name, score, place, matches, draw_got, favs, homes, perfect)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      s,
      1 + (select count(*) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'matches')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'drawGot')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'favs')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'homes')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'perfect')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
-- Wins only count in games with points (a "just for laughs" game has no winner).
create or replace function public.doodle_telephone_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.matches, gp.draw_got, gp.favs, gp.homes, gp.perfect
    from doodle_telephone_game_players gp join doodle_telephone_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where scored and place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine where scored),
    'matches', (select coalesce(sum(matches), 0) from mine),
    'drawGot', (select coalesce(sum(draw_got), 0) from mine),
    'favs', (select coalesce(sum(favs), 0) from mine),
    'homes', (select coalesce(sum(homes), 0) from mine),
    'perfect', (select coalesce(sum(perfect), 0) from mine),
    'bestScore', (select coalesce(max(score), 0) from mine where scored),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.doodle_telephone_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', doodle_telephone_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.scored, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from doodle_telephone_game_players q where q.game_id = g.id) as table
        from doodle_telephone_game_players me join doodle_telephone_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- [{ id, name, games, wins, winPct, matches, drawGot, favs, homes, perfect, bestScore, lastPlayed }]
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.doodle_telephone_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'favs')::int desc, (x ->> 'games')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || doodle_telephone_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from doodle_telephone_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.doodle_telephone_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(doodle_telephone_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.doodle_telephone_leaderboard_all() from public, anon, authenticated;
revoke all on function public.doodle_telephone_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

revoke all on function public.doodle_telephone_report_game(jsonb) from public, anon;
grant execute on function public.doodle_telephone_report_game(jsonb) to authenticated;
