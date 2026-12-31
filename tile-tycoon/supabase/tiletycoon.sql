-- Tile Tycoon: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.tiletycoon_games (
  id text primary key,
  mode text not null check (mode in ('offline', 'online')),
  players int not null check (players between 2 and 6),
  people int not null check (people between 1 and 6),     -- people (not computers) at the table
  turns int not null,
  shares_shown boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.tiletycoon_game_players (
  game_id text not null references public.tiletycoon_games (id) on delete cascade,
  seat int not null check (seat between 0 and 5),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  cash int not null,          -- final money after the last bonuses and sales
  place int not null check (place between 1 and 6),
  bonuses int not null default 0,   -- all merger and end-of-game bonuses
  founded int not null default 0,   -- companies started
  mergers int not null default 0,   -- mergers caused by their tile
  primary key (game_id, seat)
);
create index if not exists tiletycoon_gp_player on public.tiletycoon_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.tiletycoon_games enable row level security;
alter table public.tiletycoon_game_players enable row level security;
drop policy if exists tiletycoon_read on public.tiletycoon_games;
drop policy if exists tiletycoon_read on public.tiletycoon_game_players;
create policy tiletycoon_read on public.tiletycoon_games for select using (true);
create policy tiletycoon_read on public.tiletycoon_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
-- Places are worked out here from the final money (a tie shares the place).
create or replace function public.tiletycoon_report_game(g jsonb)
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
  cashes int[] := '{}';
  c int;
  clamp int := 10000000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 6 then raise exception 'Need 2 to 6 players.'; end if;
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
    if not coalesce((p ->> 'isBot')::boolean, false) then people := people + 1; end if;
    cashes := cashes || least(greatest(coalesce((p ->> 'cash')::int, 0), 0), clamp);
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if people < 1 then raise exception 'Nobody played.'; end if;
  if exists (select 1 from tiletycoon_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into tiletycoon_games (id, mode, players, people, turns, shares_shown, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'online' then 'online' else 'offline' end,
    n, people,
    least(greatest(coalesce((g ->> 'turns')::int, 0), 0), 1000),
    coalesce((g ->> 'sharesShown')::boolean, false),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    c := cashes[i + 1];
    insert into tiletycoon_game_players (game_id, seat, player_id, name, is_bot, cash, place, bonuses, founded, mergers)
    values (gid, i, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false),
      c,
      1 + (select count(*) from unnest(cashes) x where x > c),
      least(greatest(coalesce((p ->> 'bonuses')::int, 0), 0), clamp),
      least(greatest(coalesce((p ->> 'founded')::int, 0), 0), 100),
      least(greatest(coalesce((p ->> 'mergers')::int, 0), 0), 100));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.tiletycoon_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.cash, gp.place, gp.bonuses, gp.founded, gp.mergers
    from tiletycoon_game_players gp join tiletycoon_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'avgPlace', (select round(avg(place), 1) from mine),
    'bestCash', (select max(cash) from mine),
    'avgCash', (select round(avg(cash)) from mine),
    'bonuses', (select coalesce(sum(bonuses), 0) from mine),
    'founded', (select coalesce(sum(founded), 0) from mine),
    'mergers', (select coalesce(sum(mergers), 0) from mine),
    'peopleGames', (select count(*) from mine where people >= 2),
    'peopleWins', (select count(*) from mine where people >= 2 and place = 1),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.tiletycoon_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', tiletycoon_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from tiletycoon_game_players me
        join tiletycoon_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.cash,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'cash', q.cash) order by q.place, q.seat)
             from tiletycoon_game_players q where q.game_id = g.id) as table
        from tiletycoon_game_players me join tiletycoon_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from tiletycoon_game_players me join tiletycoon_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.tiletycoon_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || tiletycoon_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from tiletycoon_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.tiletycoon_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(tiletycoon_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.tiletycoon_leaderboard_all() from public, anon, authenticated;

revoke all on function public.tiletycoon_report_game(jsonb) from public, anon;
grant execute on function public.tiletycoon_report_game(jsonb) to authenticated;
revoke all on function public.tiletycoon_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.tiletycoon_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.tiletycoon_stats(uuid) to authenticated;
grant execute on function public.tiletycoon_leaderboard() to anon, authenticated;
