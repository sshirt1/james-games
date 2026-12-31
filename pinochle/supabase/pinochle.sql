-- Clabyosh Pinochle: player accounts and lifetime stats.
-- Run this whole file once in your Supabase project: SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.pinochle_players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 20),
  created_at timestamptz not null default now()
);
create unique index if not exists pinochle_players_name_key on public.pinochle_players (lower(name));

-- 🙈 "Hide me from the Leaderboard": a player can keep their name off the Leaderboard and other people's 📊 Stats.
alter table public.pinochle_players add column if not exists hidden boolean not null default false;
-- True when p asked to be hidden and the signed-in player is neither p nor one of p's 👥 friends.
-- "Hide me" only keeps you off the public 🌟 trophies and out of strangers' 📊 Stats: friends always see you.
create or replace function public.jg_hidden_from_me(p uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  fr boolean := false;
begin
  if p is null or p = me or not coalesce((select hidden from pinochle_players where id = p), false) then return false; end if;
  if me is null then return true; end if;
  begin
    select exists (select 1 from jg_friends where status = 'friends' and ((a = p and b = me) or (a = me and b = p))) into fr;
  exception when undefined_table then fr := false;   -- friends.sql not run yet
  end;
  return not fr;
end $$;
create or replace function public.jg_set_hidden(p_hidden boolean)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  update pinochle_players set hidden = coalesce(p_hidden, false) where id = auth.uid();
  return coalesce(p_hidden, false);
end;
$$;
create or replace function public.jg_my_hidden()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select hidden from pinochle_players where id = auth.uid()), false);
$$;
revoke all on function public.jg_set_hidden(boolean) from public, anon;
revoke all on function public.jg_my_hidden() from public, anon;
grant execute on function public.jg_hidden_from_me(uuid) to anon, authenticated;
grant execute on function public.jg_set_hidden(boolean) to authenticated;
grant execute on function public.jg_my_hidden() to authenticated;

-- 👥 Who can see p's standings and 📊 Stats: yourself and your friends (stats/supabase/friends.sql), always, even if p
-- turned on 🙈 Hide me. Everyone else only shows up in the public 🌟 trophies (jg_trophies() in stats/supabase/medals.sql).
create or replace function public.jg_can_see(p uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  ok boolean := false;
begin
  if p is null or me is null then return false; end if;
  if p = me then return true; end if;
  begin
    select exists (select 1 from jg_friends where status = 'friends' and ((a = p and b = me) or (a = me and b = p))) into ok;
  exception when undefined_table then ok := false;   -- friends.sql not run yet
  end;
  return ok;
end $$;
revoke all on function public.jg_can_see(uuid) from public, anon;
grant execute on function public.jg_can_see(uuid) to authenticated;

create table if not exists public.pinochle_games (
  id text primary key,
  mode text not null check (mode in ('solo', 'online')),
  target int not null,
  winner_team int not null check (winner_team in (0, 1)),
  score0 int not null,
  score1 int not null,
  per_player numeric(6, 2) not null default 0,   -- dollars each winner collects
  rounds int not null,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id)
);

create table if not exists public.pinochle_game_players (
  game_id text not null references public.pinochle_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  team int not null check (team in (0, 1)),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = computer or guest
  name text not null,
  is_bot boolean not null default false,
  primary key (game_id, seat)
);
create index if not exists pinochle_gp_player on public.pinochle_game_players (player_id);

create table if not exists public.pinochle_rounds (
  game_id text not null references public.pinochle_games (id) on delete cascade,
  round_no int not null,
  dealer int,
  bidder_seat int not null,
  bid int not null,
  trump int not null,
  made boolean not null,
  forced boolean not null default false,
  meld0 int, meld1 int, cards0 int, cards1 int, gained0 int, gained1 int,
  primary key (game_id, round_no)
);

-- Everyone can read game stats; nobody writes the tables directly (only through the functions below).
alter table public.pinochle_players enable row level security;
alter table public.pinochle_games enable row level security;
alter table public.pinochle_game_players enable row level security;
alter table public.pinochle_rounds enable row level security;
drop policy if exists pinochle_read on public.pinochle_players;
drop policy if exists pinochle_read on public.pinochle_games;
drop policy if exists pinochle_read on public.pinochle_game_players;
drop policy if exists pinochle_read on public.pinochle_rounds;
-- Accounts aren't listed to everyone: you can read your own row; games get others' names and avatars through
-- jg_people() (stats/supabase/friends.sql), and the stats functions below.
create policy pinochle_read on public.pinochle_players for select using (id = auth.uid());
create policy pinochle_read on public.pinochle_games for select using (true);
create policy pinochle_read on public.pinochle_game_players for select using (true);
create policy pinochle_read on public.pinochle_rounds for select using (true);

-- ---------------------------------------------------------------- set my display name
create or replace function public.pinochle_set_name(p_name text)
returns public.pinochle_players
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  row public.pinochle_players;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if char_length(n) < 2 or char_length(n) > 20 then raise exception 'Name must be 2–20 characters.'; end if;
  if exists (select 1 from pinochle_players where lower(name) = lower(n) and id <> me) then
    raise exception 'That name is taken.';
  end if;
  insert into pinochle_players (id, name) values (me, n)
    on conflict (id) do update set name = excluded.name
    returning * into row;
  return row;
end $$;

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
create or replace function public.pinochle_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  p jsonb; r jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if jsonb_array_length(coalesce(g -> 'players', '[]')) <> 4 then raise exception 'Need four players.'; end if;
  if jsonb_array_length(coalesce(g -> 'rounds', '[]')) not between 1 and 200 then raise exception 'Bad rounds.'; end if;
  for i in 0..3 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from pinochle_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into pinochle_games (id, mode, target, winner_team, score0, score1, per_player, rounds, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'solo' then 'solo' else 'online' end,
    least(greatest(coalesce((g ->> 'target')::int, 1000), 100), 100000),
    case when (g ->> 'winnerTeam')::int = 1 then 1 else 0 end,
    coalesce((g -> 'scores' ->> 0)::int, 0), coalesce((g -> 'scores' ->> 1)::int, 0),
    least(greatest(coalesce((g ->> 'perPlayer')::numeric, 0), 0), 100),
    jsonb_array_length(g -> 'rounds'),
    case when g ? 'startedAt' and (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..3 loop
    p := g -> 'players' -> i;
    insert into pinochle_game_players (game_id, seat, team, player_id, name, is_bot)
    values (gid, i, i % 2, nullif(p ->> 'userId', '')::uuid,
      left(coalesce(nullif(p ->> 'name', ''), case when (p ->> 'isBot')::boolean then 'Computer' else 'Guest' end), 24),
      coalesce((p ->> 'isBot')::boolean, false));
  end loop;

  i := 0;
  for r in select * from jsonb_array_elements(g -> 'rounds') loop
    i := i + 1;
    insert into pinochle_rounds (game_id, round_no, dealer, bidder_seat, bid, trump, made, forced,
      meld0, meld1, cards0, cards1, gained0, gained1)
    values (gid, i, (r ->> 'dealer')::int, (r ->> 'bidder')::int, (r ->> 'bid')::int, (r ->> 'trump')::int,
      coalesce((r ->> 'made')::boolean, false), coalesce((r ->> 'forced')::boolean, false),
      (r -> 'meld' ->> 0)::int, (r -> 'meld' ->> 1)::int, (r -> 'cardPts' ->> 0)::int, (r -> 'cardPts' ->> 1)::int,
      (r -> 'gained' ->> 0)::int, (r -> 'gained' ->> 1)::int);
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.pinochle_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.team, (gp.team = g.winner_team) as won
    from pinochle_game_players gp join pinochle_games g on g.id = gp.game_id
    where gp.player_id = p
  ), bids as (
    select r.* from pinochle_rounds r
    join pinochle_game_players gp on gp.game_id = r.game_id and gp.seat = r.bidder_seat
    where gp.player_id = p
  ), hands as (
    select r.*, gp.team from pinochle_rounds r
    join pinochle_game_players gp on gp.game_id = r.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where won),
    'losses', (select count(*) from mine where not won),
    'winPct', (select round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) from mine),
    'money', (select coalesce(sum(case when won then per_player else -per_player end), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine),
    'onlineGames', (select count(*) from mine where mode = 'online'),
    'onlineWins', (select count(*) from mine where mode = 'online' and won),
    'soloGames', (select count(*) from mine where mode = 'solo'),
    'bids', (select count(*) from bids),
    'bidsMade', (select count(*) from bids where made),
    'bidMakePct', (select round(100.0 * count(*) filter (where made) / nullif(count(*), 0), 1) from bids),
    'avgBid', (select round(avg(bid)) from bids),
    'bestBid', (select max(bid) from bids where made),
    'forced170', (select count(*) from bids where forced),
    'bigBidsMade', (select count(*) from bids where made and bid >= 350),
    'hands', (select count(*) from hands),
    'avgTeamMeld', (select round(avg(case when team = 0 then meld0 else meld1 end)) from hands),
    'opponentsSetBait', (select count(*) from hands where bidder_seat % 2 <> team and not made)
  );
$$;

create or replace function public.pinochle_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name, 'created_at', created_at) from pinochle_players where id = p),
    'summary', pinochle_summary(p),
    'partners', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select p2.player_id as user_id,
          case when jg_hidden_from_me(p2.player_id) then '🙈 Hidden' else coalesce(pl.name, case when bool_or(p2.is_bot) then 'Computer partner' else 'Guest' end) end as name,
          count(*) as games,
          count(*) filter (where me.team = g.winner_team) as wins,
          count(*) filter (where me.team <> g.winner_team) as losses,
          round(100.0 * count(*) filter (where me.team = g.winner_team) / count(*), 1) as "winPct"
        from pinochle_game_players me
        join pinochle_game_players p2 on p2.game_id = me.game_id and p2.team = me.team and p2.seat <> me.seat
        join pinochle_games g on g.id = me.game_id
        left join pinochle_players pl on pl.id = p2.player_id
        where me.player_id = p
        group by p2.player_id, pl.name, case when p2.player_id is null then p2.is_bot end
      ) x), '[]'::jsonb),
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(distinct me.game_id) as games,
          count(distinct me.game_id) filter (where me.team = g.winner_team) as wins,
          count(distinct me.game_id) filter (where me.team <> g.winner_team) as losses,
          round(100.0 * count(distinct me.game_id) filter (where me.team = g.winner_team) / count(distinct me.game_id), 1) as "winPct"
        from pinochle_game_players me
        join pinochle_game_players o on o.game_id = me.game_id and o.team <> me.team and o.player_id is not null
        join pinochle_games g on g.id = me.game_id
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.rounds, g.per_player,
          (me.team = g.winner_team) as won,
          case when me.team = 0 then g.score0 else g.score1 end as us,
          case when me.team = 0 then g.score1 else g.score0 end as them,
          (select name from pinochle_game_players q where q.game_id = g.id and q.team = me.team and q.seat <> me.seat) as partner,
          (select jsonb_agg(name order by seat) from pinochle_game_players q where q.game_id = g.id and q.team <> me.team) as opponents
        from pinochle_game_players me join pinochle_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.team = g.winner_team then 1 else 0 end) order by g.ended_at)
      from pinochle_game_players me join pinochle_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.pinochle_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (select jsonb_build_object('id', id, 'name', name) || pinochle_summary(id) as x from pinochle_players) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.pinochle_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(pinochle_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.pinochle_leaderboard_all() from public, anon, authenticated;

-- ---------------------------------------------------------------- avatars
-- A build-your-own cartoon face for each account, used by every James Games game (see pinochle/js/avatar.js).
-- It's a small object of numbers, e.g. {"skin": 2, "hair": 3, "hc": 1, ...}; each number picks one option.
alter table public.pinochle_players add column if not exists avatar jsonb;

create or replace function public.pinochle_set_avatar(p_avatar jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if p_avatar is not null and (
       jsonb_typeof(p_avatar) <> 'object'
    or char_length(p_avatar::text) > 300
    or exists (select 1 from jsonb_each(p_avatar) e
               where e.key !~ '^[a-z]{1,8}$' or jsonb_typeof(e.value) <> 'number'
                  or (e.value #>> '{}')::numeric not between 0 and 50
                  or (e.value #>> '{}')::numeric <> floor((e.value #>> '{}')::numeric))) then
    raise exception 'Bad avatar.';
  end if;
  update pinochle_players set avatar = p_avatar where id = me;
  if not found then raise exception 'Not signed in.'; end if;
  return p_avatar;
end $$;

revoke all on function public.pinochle_set_avatar(jsonb) from public, anon;
grant execute on function public.pinochle_set_avatar(jsonb) to authenticated;

revoke all on function public.pinochle_set_name(text) from public, anon;
revoke all on function public.pinochle_report_game(jsonb) from public, anon;
grant execute on function public.pinochle_set_name(text) to authenticated;
grant execute on function public.pinochle_report_game(jsonb) to authenticated;
revoke all on function public.pinochle_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.pinochle_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.pinochle_stats(uuid) to authenticated;
grant execute on function public.pinochle_leaderboard() to anon, authenticated;
