-- If You Were…: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again so If You Were…'s medals switch on.

-- ---------------------------------------------------------------- tables
create table if not exists public.if_you_were_games (
  id text primary key,
  players int not null check (players between 2 and 16),
  rounds int not null,
  extras int not null default 0,          -- extra names the host added (a pet, Grandma…)
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.if_you_were_game_players (
  game_id text not null references public.if_you_were_games (id) on delete cascade,
  seat int not null check (seat between 0 and 15),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest
  name text not null,
  score int not null,
  place int not null check (place between 1 and 16),
  picks int not null default 0,      -- rounds they picked in
  matches int not null default 0,    -- 👥 picked the most popular answer
  reads int not null default 0,      -- 🔮 picked what the person picked for themselves
  about int not null default 0,      -- rounds about them
  knew_self int not null default 0,  -- 🪞 rounds about them where their own pick was the most popular
  primary key (game_id, seat)
);
create index if not exists if_you_were_gp_player on public.if_you_were_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.if_you_were_games enable row level security;
alter table public.if_you_were_game_players enable row level security;
drop policy if exists if_you_were_read on public.if_you_were_games;
drop policy if exists if_you_were_read on public.if_you_were_game_players;
create policy if_you_were_read on public.if_you_were_games for select using (true);
create policy if_you_were_read on public.if_you_were_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who played may report it; the first report wins.
-- Places are worked out here from the final scores.
create or replace function public.if_you_were_report_game(g jsonb)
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
  if n not between 2 and 16 then raise exception 'Need 2 to 16 players.'; end if;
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
  if exists (select 1 from if_you_were_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into if_you_were_games (id, players, rounds, extras, started_at, reported_by)
  values (gid, n,
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), 1000),
    least(greatest(coalesce((g ->> 'extras')::int, 0), 0), 50),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    s := scores[i + 1];
    insert into if_you_were_game_players (game_id, seat, player_id, name, score, place, picks, matches, reads, about, knew_self)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      s,
      1 + (select count(*) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'picks')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'matches')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'reads')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'about')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'knewSelf')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.if_you_were_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.picks, gp.matches, gp.reads, gp.about, gp.knew_self
    from if_you_were_game_players gp join if_you_were_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'picks', (select coalesce(sum(picks), 0) from mine),
    'matches', (select coalesce(sum(matches), 0) from mine),
    'matchPct', (select round(100.0 * sum(matches) / nullif(sum(picks), 0), 1) from mine),
    'reads', (select coalesce(sum(reads), 0) from mine),
    'about', (select coalesce(sum(about), 0) from mine),
    'knewSelf', (select coalesce(sum(knew_self), 0) from mine),
    'bestScore', (select max(score) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.if_you_were_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', if_you_were_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from if_you_were_game_players q where q.game_id = g.id) as table
        from if_you_were_game_players me join if_you_were_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.if_you_were_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'matches')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || if_you_were_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from if_you_were_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.if_you_were_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(if_you_were_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.if_you_were_leaderboard_all() from public, anon, authenticated;

revoke all on function public.if_you_were_report_game(jsonb) from public, anon;
grant execute on function public.if_you_were_report_game(jsonb) to authenticated;
revoke all on function public.if_you_were_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.if_you_were_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.if_you_were_stats(uuid) to authenticated;
grant execute on function public.if_you_were_leaderboard() to anon, authenticated;
