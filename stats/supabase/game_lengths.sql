-- James Games: ⏱ how long games take.
-- The online games' waiting rooms show "⏱ About 20 min", worked out from the host's settings and the number
-- of players (pinochle/js/gametime.js). After each finished online game, the host's device sends how long it
-- really took, so the guesses get better over time. The home page shows each game's usual length too.
--
-- Run this whole file once in Supabase (SQL Editor → New query → paste → Run). It is safe to run again.
--
-- What is recorded for each finished online game: the game (its folder name), a scrambled number for that one
-- game (so it's only counted once), the settings that change how long it takes (like "rounds=5|turn=120"),
-- the number of players, how many minutes it took, what the settings guess said, and the time.
-- No names, no accounts, no device numbers. Nobody can read the rows: the site only gets averages
-- (the middle value of similar games), through the functions below.

create table if not exists public.jg_game_lengths (
  id bigserial primary key,
  at timestamptz not null default now(),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  gid text not null check (gid ~ '^[a-z0-9]{1,24}$'),
  key text check (key is null or (length(key) <= 120 and key ~ '^[a-z0-9=|._-]*$')), -- null: an older game, settings not known
  players int not null check (players between 1 and 500),
  minutes real not null check (minutes > 0 and minutes <= 240),
  predicted real check (predicted is null or (predicted > 0 and predicted <= 600)), -- the settings guess when it started
  source text not null default 'live' check (source in ('live', 'history'))
);
create unique index if not exists jg_game_lengths_one on public.jg_game_lengths (game, gid);
create index if not exists jg_game_lengths_game on public.jg_game_lengths (game, key, players);
alter table public.jg_game_lengths enable row level security;   -- no policies: only the functions below use it
revoke all on table public.jg_game_lengths from anon, authenticated;
revoke all on sequence public.jg_game_lengths_id_seq from anon, authenticated;

-- Called by the host's device when an online game ends. Anyone may call it (guests host games too).
-- Games shorter than 1 minute or longer than 4 hours are left out (a game left open, a test).
create or replace function public.jg_log_game_length(p_game text, p_gid text, p_key text, p_players int,
                                                     p_seconds int, p_predicted real default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_game !~ '^[a-z0-9-]{1,32}$' or p_gid !~ '^[a-z0-9]{1,24}$' then return; end if;
  if p_key is not null and (length(p_key) > 120 or p_key !~ '^[a-z0-9=|._-]*$') then return; end if;
  if p_players is null or p_players < 1 or p_players > 500 then return; end if;
  if p_seconds is null or p_seconds < 60 or p_seconds > 4 * 3600 then return; end if;
  if p_predicted is not null and (p_predicted <= 0 or p_predicted > 600) then p_predicted := null; end if;
  insert into public.jg_game_lengths (game, gid, key, players, minutes, predicted)
  values (p_game, p_gid, nullif(p_key, ''), p_players, p_seconds / 60.0, p_predicted)
  on conflict (game, gid) do nothing;
end $$;
revoke all on function public.jg_log_game_length(text, text, text, int, int, real) from public;
grant execute on function public.jg_log_game_length(text, text, text, int, int, real) to anon, authenticated;

-- For one game's waiting room: the middle length of games with the same settings and number of players
-- (n = how many), and one row with key '*' and players 0 giving how far off the settings guess usually is
-- (ratio = real minutes ÷ guessed minutes; 1.2 means games take 20% longer than guessed).
-- Only these averages leave the database. The last year of games counts.
create or replace function public.jg_game_lengths(p_game text)
returns table (key text, players int, n int, minutes real, ratio real)
language sql stable security definer set search_path = public as $$
  with g as (
    select * from public.jg_game_lengths l
    where l.game = p_game and l.at > now() - interval '365 days'
  )
  select g.key, g.players, count(*)::int,
         (percentile_cont(0.5) within group (order by g.minutes))::real,
         (percentile_cont(0.5) within group (order by g.minutes / g.predicted) filter (where g.predicted is not null))::real
  from g where g.key is not null
  group by g.key, g.players
  union all
  select '*', 0, count(*)::int,
         (percentile_cont(0.5) within group (order by g.minutes))::real,
         (percentile_cont(0.5) within group (order by g.minutes / g.predicted))::real
  from g where g.predicted is not null
  having count(*) > 0;
$$;
revoke all on function public.jg_game_lengths(text) from public;
grant execute on function public.jg_game_lengths(text) to anon, authenticated;

-- For the home page: each game's usual length (the middle value of its online games in the last year).
create or replace function public.jg_game_lengths_typical()
returns table (game text, n int, minutes real)
language sql stable security definer set search_path = public as $$
  select l.game, count(*)::int, (percentile_cont(0.5) within group (order by l.minutes))::real
  from public.jg_game_lengths l
  where l.at > now() - interval '365 days'
  group by l.game;
$$;
revoke all on function public.jg_game_lengths_typical() from public;
grant execute on function public.jg_game_lengths_typical() to anon, authenticated;

-- Start from what's already saved: online games that the stats tables already have a start and end time for.
-- Their settings aren't known (key is null), so they only count toward each game's usual length on the home page.
-- Safe to run again: each game is only added once, and only games from before this was set up (live ones are sent by the games).
do $$
declare
  t record;
begin
  for t in select * from (values
      ('yaniv_games', 'yaniv', 'mode = ''online''', 'g.players'),
      ('casino_games', 'casino', 'mode = ''online''', 'g.players'),
      ('chinese_patience_games', 'chinese-patience', 'mode = ''online''', 'g.players'),
      ('tiletycoon_games', 'tile-tycoon', 'mode = ''online''', 'g.players'),
      ('island_builders_games', 'island-builders', 'mode = ''online''', 'g.players'),
      ('pinochle_games', 'pinochle', 'mode = ''online''', '4'),
      ('capture_the_flag_games', 'capture-the-flag', 'online', 'g.players'),
      ('letter_lists_games', 'letter-lists', 'online', 'g.players'),
      ('gem_hunt_games', 'gem-hunt', 'online', 'g.players'),
      ('word_shake_games', 'word-shake', 'online', 'g.players'),
      ('mind_match_games', 'mind-match', 'true', 'g.players'),
      ('mind_meter_games', 'mind-meter', 'true', 'g.players'),
      ('if_you_were_games', 'if-you-were', 'true', 'g.players'),
      ('two_truths_games', 'two-truths', 'true', 'g.players'),
      ('draw_guess_games', 'draw-guess', 'true', 'g.players'),
      ('family_game_games', 'family-game', 'true', 'g.players'),
      ('doodle_telephone_games', 'doodle-telephone', 'true', 'g.players'),
      ('bingo_games', 'bingo', 'true', 'g.players'),
      ('germ_patrol_games', 'germ-patrol', 'true', 'g.players'),
      ('letter_dash_games', 'letter-dash', 'true', 'g.players'),
      ('dogdoku_race_games', 'dogdoku-race', 'true', 'g.players')
    ) as v(tbl, game, cond, pl)
  loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    begin   -- one table that doesn't fit (an older column layout) doesn't stop the others
    execute format(
      'insert into public.jg_game_lengths (at, game, gid, key, players, minutes, predicted, source)
       select g.ended_at, %L, left(md5(g.id::text), 20), null, greatest(1, least(500, %s)),
              extract(epoch from g.ended_at - g.started_at) / 60.0, null, ''history''
       from public.%I g
       where %s and g.started_at is not null and g.ended_at < timestamptz ''2026-12-21 06:00+00''
         and g.ended_at - g.started_at between interval ''1 minute'' and interval ''4 hours''
       on conflict (game, gid) do nothing',
      t.game, t.pl, t.tbl, t.cond);
    exception when others then
      raise notice 'game lengths: skipped % (%)', t.tbl, sqlerrm;
    end;
  end loop;
end $$;
