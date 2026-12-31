-- Letter Lists: lifetime stats and the family's own categories, for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).

-- ---------------------------------------------------------------- tables
create table if not exists public.letter_lists_games (
  id text primary key,
  online boolean not null default false,  -- false = against computers on one device
  -- mode (added below): 'classic' = Regular, 'match' = points for matching other people
  players int not null check (players between 2 and 8),
  cats int not null,                      -- categories per round
  seconds int not null,                   -- timer
  rounds int not null,
  end_type text not null check (end_type in ('points', 'rounds')),
  end_value int not null,
  cancel boolean not null default true,   -- same answers cancel out
  bonus boolean not null default false,   -- bonus for extra words starting with the letter
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.letter_lists_game_players (
  game_id text not null references public.letter_lists_games (id) on delete cascade,
  seat int not null check (seat between 0 and 7),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest or computer
  name text not null,
  is_bot boolean not null default false,
  level text,                       -- computers: easy, medium or hard
  score int not null,
  place int not null check (place between 1 and 8),
  good int not null default 0,      -- answers that counted
  unique_answers int not null default 0, -- answers that scored (nobody else had them, when they cancel)
  bonus int not null default 0,     -- extra points from bonus words
  best_round int not null default 0,
  primary key (game_id, seat)
);
-- Added with Match mode (safe to run again on an older copy of these tables):
alter table public.letter_lists_games add column if not exists mode text not null default 'classic';
alter table public.letter_lists_games add column if not exists team boolean not null default false; -- 2 players in Match mode: one shared team score, no winner
alter table public.letter_lists_game_players add column if not exists matches int not null default 0; -- answers the same as someone else's
create index if not exists letter_lists_gp_player on public.letter_lists_game_players (player_id);

-- The family's own categories: each account keeps its own list.
create table if not exists public.letter_lists_categories (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists letter_lists_categories_unique on public.letter_lists_categories (player_id, lower(name));

-- Everyone can read stats; nobody writes the tables directly (only through the functions below).
alter table public.letter_lists_games enable row level security;
alter table public.letter_lists_game_players enable row level security;
alter table public.letter_lists_categories enable row level security;
drop policy if exists letter_lists_read on public.letter_lists_games;
drop policy if exists letter_lists_read on public.letter_lists_game_players;
create policy letter_lists_read on public.letter_lists_games for select using (true);
create policy letter_lists_read on public.letter_lists_game_players for select using (true);
-- categories: no direct access at all; the functions below read and write your own.

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who sat at the table may report it; the first report wins.
-- Places are worked out here from the final scores.
create or replace function public.letter_lists_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  p jsonb;
  i int;
  pid uuid;
  bot boolean;
  found_me boolean := false;
  scores int[] := '{}';
  s int;
  cl int := 100000;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 2 and 8 then raise exception 'Need 2 to 8 players.'; end if;
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    bot := coalesce((p ->> 'isBot')::boolean, false);
    pid := case when bot then null else nullif(p ->> 'userId', '')::uuid end;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then
      raise exception 'Unknown player account.';
    end if;
    if pid = me then found_me := true; end if;
    scores := scores || least(greatest(coalesce((p ->> 'score')::int, 0), 0), 10000);
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from letter_lists_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into letter_lists_games (id, mode, team, online, players, cats, seconds, rounds, end_type, end_value, cancel, bonus, started_at, reported_by)
  values (gid,
    case when g ->> 'mode' = 'match' then 'match' else 'classic' end,
    coalesce((g ->> 'team')::boolean, false) and g ->> 'mode' = 'match' and n = 2,
    coalesce((g ->> 'online')::boolean, false),
    n,
    least(greatest(coalesce((g ->> 'cats')::int, 6), 1), 30),
    least(greatest(coalesce((g ->> 'seconds')::int, 120), 10), 3600),
    least(greatest(coalesce((g ->> 'rounds')::int, 0), 0), 1000),
    case when g ->> 'endType' = 'points' then 'points' else 'rounds' end,
    least(greatest(coalesce((g ->> 'endValue')::int, 5), 1), 1000),
    coalesce((g ->> 'cancel')::boolean, true),
    coalesce((g ->> 'bonus')::boolean, false),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    bot := coalesce((p ->> 'isBot')::boolean, false);
    s := scores[i + 1];
    insert into letter_lists_game_players (game_id, seat, player_id, name, is_bot, level, score, place, good, unique_answers, bonus, best_round, matches)
    values (gid, i,
      case when bot then null else nullif(p ->> 'userId', '')::uuid end,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when bot then 'Computer' else 'Guest' end), 24),
      bot,
      case when bot and p ->> 'level' in ('easy', 'medium', 'hard') then p ->> 'level' end,
      s,
      1 + (select count(*) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'good')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'unique')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'bonus')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'best')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'matches')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.letter_lists_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.good, gp.unique_answers, gp.bonus as bonus_pts, gp.best_round, gp.matches
    from letter_lists_game_players gp join letter_lists_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1 and not team),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine where not team),
    'onlineGames', (select count(*) from mine where online),
    'onlineWins', (select count(*) from mine where online and place = 1 and not team),
    'teamGames', (select count(*) from mine where team),
    'bestTeam', (select coalesce(max(score), 0) from mine where team),
    'answers', (select coalesce(sum(good), 0) from mine),
    'unique', (select coalesce(sum(unique_answers), 0) from mine),
    'bonus', (select coalesce(sum(bonus_pts), 0) from mine),
    'bestRound', (select coalesce(max(best_round), 0) from mine),
    'matches', (select coalesce(sum(matches), 0) from mine),
    'matchGames', (select count(*) from mine where mode = 'match'),
    'matchWins', (select count(*) from mine where mode = 'match' and place = 1 and not team),
    'rounds', (select coalesce(sum(rounds), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.letter_lists_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', letter_lists_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.team, g.online, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from letter_lists_game_players q where q.game_id = g.id) as table
        from letter_lists_game_players me join letter_lists_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- For the Family Stats page (stats/) and the game's own Stats screen: [{ id, name, games, wins, winPct, answers, ... }]
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.letter_lists_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || letter_lists_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from letter_lists_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.letter_lists_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(letter_lists_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.letter_lists_leaderboard_all() from public, anon, authenticated;

-- ---------------------------------------------------------------- our own categories
create or replace function public.letter_lists_my_categories()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(name order by created_at, name), '[]'::jsonb)
  from letter_lists_categories where player_id = auth.uid();
$$;

create or replace function public.letter_lists_add_category(p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  nm text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 40);
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Unknown player account.'; end if;
  if char_length(nm) < 2 then raise exception 'Type a longer category.'; end if;
  if (select count(*) from letter_lists_categories where player_id = me) >= 200 then raise exception 'That’s a lot of categories! Delete some first.'; end if;
  insert into letter_lists_categories (player_id, name) values (me, nm) on conflict do nothing;
  return letter_lists_my_categories();
end $$;

create or replace function public.letter_lists_remove_category(p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  delete from letter_lists_categories where player_id = auth.uid() and lower(name) = lower(btrim(coalesce(p_name, '')));
  return letter_lists_my_categories();
end $$;

revoke all on function public.letter_lists_report_game(jsonb) from public, anon;
grant execute on function public.letter_lists_report_game(jsonb) to authenticated;
revoke all on function public.letter_lists_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.letter_lists_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.letter_lists_stats(uuid) to authenticated;
grant execute on function public.letter_lists_leaderboard() to anon, authenticated;
revoke all on function public.letter_lists_my_categories() from public, anon;
revoke all on function public.letter_lists_add_category(text) from public, anon;
revoke all on function public.letter_lists_remove_category(text) from public, anon;
grant execute on function public.letter_lists_my_categories() to authenticated;
grant execute on function public.letter_lists_add_category(text) to authenticated;
grant execute on function public.letter_lists_remove_category(text) to authenticated;
