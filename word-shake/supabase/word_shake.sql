-- Word Shake: lifetime stats for signed-in players.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Then run stats/supabase/medals.sql again so Word Shake gets its medals.

-- ---------------------------------------------------------------- tables
create table if not exists public.word_shake_games (
  id text primary key,
  online boolean not null default false,  -- false = against computers on one device
  players int not null check (players between 2 and 8),
  size int not null,                      -- 4, 5 or 6 (the grid is size × size)
  seconds int not null,                   -- round timer
  rounds int not null,
  min_len int not null default 3,         -- shortest word that counts
  words text not null default 'everyday', -- word list: 'everyday' or 'all'
  cancel boolean not null default true,   -- words more than one player found are crossed out
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.word_shake_game_players (
  game_id text not null references public.word_shake_games (id) on delete cascade,
  seat int not null check (seat between 0 and 7),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = guest or computer
  name text not null,
  is_bot boolean not null default false,
  level text,                       -- computers: easy, medium, hard or ultra
  score int not null,
  place int not null check (place between 1 and 8),
  words int not null default 0,     -- words found
  unique_words int not null default 0, -- words nobody else found
  longest text not null default '', -- the longest word found
  best_round int not null default 0,
  primary key (game_id, seat)
);
create index if not exists word_shake_gp_player on public.word_shake_game_players (player_id);

-- Everyone can read stats; nobody writes the tables directly (only through the function below).
alter table public.word_shake_games enable row level security;
alter table public.word_shake_game_players enable row level security;
drop policy if exists word_shake_read on public.word_shake_games;
drop policy if exists word_shake_read on public.word_shake_game_players;
create policy word_shake_read on public.word_shake_games for select using (true);
create policy word_shake_read on public.word_shake_game_players for select using (true);

-- ---------------------------------------------------------------- record a finished game
-- Any signed-in player who was in the game may report it; the first report wins.
-- Places are worked out here from the final scores.
create or replace function public.word_shake_report_game(g jsonb)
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
    scores := scores || least(greatest(coalesce((p ->> 'score')::int, 0), 0), 100000);
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from word_shake_games where id = gid) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into word_shake_games (id, online, players, size, seconds, rounds, min_len, words, cancel, started_at, reported_by)
  values (gid,
    coalesce((g ->> 'online')::boolean, false),
    n,
    least(greatest(coalesce((g ->> 'size')::int, 4), 3), 8),
    least(greatest(coalesce((g ->> 'seconds')::int, 120), 10), 3600),
    least(greatest(coalesce((g ->> 'rounds')::int, 1), 1), 100),
    least(greatest(coalesce((g ->> 'minLen')::int, 3), 2), 8),
    case when g ->> 'words' = 'all' then 'all' else 'everyday' end,
    coalesce((g ->> 'cancel')::boolean, true),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end,
    me);

  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    bot := coalesce((p ->> 'isBot')::boolean, false);
    s := scores[i + 1];
    insert into word_shake_game_players (game_id, seat, player_id, name, is_bot, level, score, place, words, unique_words, longest, best_round)
    values (gid, i,
      case when bot then null else nullif(p ->> 'userId', '')::uuid end,
      left(coalesce(nullif(btrim(p ->> 'name'), ''), case when bot then 'Computer' else 'Guest' end), 24),
      bot,
      case when bot and p ->> 'level' in ('easy', 'medium', 'hard', 'ultra') then p ->> 'level' end,
      s,
      1 + (select count(*) from unnest(scores) x where x > s),
      least(greatest(coalesce((p ->> 'words')::int, 0), 0), cl),
      least(greatest(coalesce((p ->> 'unique')::int, 0), 0), cl),
      left(lower(regexp_replace(coalesce(p ->> 'longest', ''), '[^A-Za-z]', '', 'g')), 20),
      least(greatest(coalesce((p ->> 'best')::int, 0), 0), cl));
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.word_shake_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.words as found, gp.unique_words, gp.longest, gp.best_round
    from word_shake_game_players gp join word_shake_games g on g.id = gp.game_id
    where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine),
    'onlineGames', (select count(*) from mine where online),
    'onlineWins', (select count(*) from mine where online and place = 1),
    'words', (select coalesce(sum(found), 0) from mine),
    'unique', (select coalesce(sum(unique_words), 0) from mine),
    'longest', (select coalesce(max(char_length(longest)), 0) from mine),
    'longestWord', (select longest from mine order by char_length(longest) desc, ended_at limit 1),
    'bestRound', (select coalesce(max(best_round), 0) from mine),
    'bestScore', (select coalesce(max(score), 0) from mine),
    'rounds', (select coalesce(sum(rounds), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.word_shake_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', word_shake_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.online, g.ended_at, g.players, g.rounds, g.size, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from word_shake_game_players q where q.game_id = g.id) as table
        from word_shake_game_players me join word_shake_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- For the Leaderboard page (stats/) and the game's own Stats screen: [{ id, name, games, wins, winPct, words, unique, ... }]
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.word_shake_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || word_shake_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from word_shake_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.word_shake_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(word_shake_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.word_shake_leaderboard_all() from public, anon, authenticated;

revoke all on function public.word_shake_report_game(jsonb) from public, anon;
grant execute on function public.word_shake_report_game(jsonb) to authenticated;
revoke all on function public.word_shake_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.word_shake_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.word_shake_stats(uuid) to authenticated;
grant execute on function public.word_shake_leaderboard() to anon, authenticated;
