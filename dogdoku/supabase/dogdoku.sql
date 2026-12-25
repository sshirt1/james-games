-- Dogdoku: Dog Path progress for signed-in players (level, streaks, stars, dogs met).
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Until it is run, the game keeps each player's progress on their device and sends it here later.

-- ---------------------------------------------------------------- tables
create table if not exists public.dogdoku_progress (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  level int not null default 1,          -- the level they are on (levels below it are beaten)
  plays int not null default 0,          -- Dog Path levels finished (won or lost)
  wins int not null default 0,
  losses int not null default 0,
  perfects int not null default 0,       -- wins without losing a heart or using a sniff hint
  streak int not null default 0,         -- wins in a row right now
  best_streak int not null default 0,
  perfect_streak int not null default 0, -- perfect wins in a row right now
  best_perfect int not null default 0,
  stars text not null default '',        -- one digit (1-3) per beaten level, level 1 first
  dogs jsonb not null default '{}',      -- { breedId: times found }
  updated_at timestamptz not null default now()
);

create table if not exists public.dogdoku_results (
  id text primary key,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  level int not null,
  won boolean not null,
  lives_lost int not null,
  hints int not null default 0,
  seconds int,
  counted boolean not null,              -- false if it wasn't the level they were on (e.g. two devices)
  played_at timestamptz not null default now()
);
create index if not exists dogdoku_results_player on public.dogdoku_results (player_id);

-- Everyone can read; nobody writes the tables directly (only through the functions below).
alter table public.dogdoku_progress enable row level security;
alter table public.dogdoku_results enable row level security;
drop policy if exists dogdoku_read on public.dogdoku_progress;
drop policy if exists dogdoku_read on public.dogdoku_results;
create policy dogdoku_read on public.dogdoku_progress for select using (true);
create policy dogdoku_read on public.dogdoku_results for select using (true);

-- ---------------------------------------------------------------- progress as the game reads it
create or replace function public.dogdoku_progress_json(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'level', level, 'plays', plays, 'wins', wins, 'losses', losses, 'perfects', perfects,
    'streak', streak, 'bestStreak', best_streak, 'perfectStreak', perfect_streak, 'bestPerfect', best_perfect,
    'stars', stars, 'dogs', dogs)
  from dogdoku_progress where player_id = p;
$$;

create or replace function public.dogdoku_my_progress()
returns jsonb
language sql stable security definer set search_path = public as $$
  select dogdoku_progress_json(auth.uid());
$$;

-- ---------------------------------------------------------------- record a finished level
-- r = { id, level, won, livesLost, hints, seconds, dogs: [breed ids found] }
-- Only the level the player is on counts (the same sums as applyResult() in dogdoku/engine.js).
-- A perfect win: no hearts lost and no sniff hints used.
create or replace function public.dogdoku_report(r jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  rid text := r ->> 'id';
  lvl int;
  lost int;
  sniffs int;
  won boolean;
  pr dogdoku_progress%rowtype;
  counted boolean;
  b text;
  n int := 0;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Unknown player account.'; end if;
  if rid is null or rid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad result id.'; end if;
  if (r ->> 'level') !~ '^[0-9]{1,6}$' then raise exception 'Bad level.'; end if;
  if exists (select 1 from dogdoku_results where id = rid) then return dogdoku_progress_json(me); end if;

  lvl := (r ->> 'level')::int;
  lost := least(greatest(coalesce((r ->> 'livesLost')::int, 3), 0), 3);
  won := coalesce((r ->> 'won')::boolean, false) and lost < 3;
  sniffs := least(greatest(coalesce((r ->> 'hints')::int, 0), 0), 99);

  insert into dogdoku_progress (player_id) values (me) on conflict do nothing;
  select * into pr from dogdoku_progress where player_id = me for update;
  counted := lvl = pr.level;

  insert into dogdoku_results (id, player_id, level, won, lives_lost, hints, seconds, counted)
  values (rid, me, lvl, won, lost,
    least(greatest(coalesce((r ->> 'hints')::int, 0), 0), 99),
    case when (r ->> 'seconds') ~ '^[0-9]{1,7}$' then (r ->> 'seconds')::int end,
    counted);

  if counted then
    pr.plays := pr.plays + 1;
    if won then
      pr.level := pr.level + 1;
      pr.wins := pr.wins + 1;
      pr.streak := pr.streak + 1;
      pr.best_streak := greatest(pr.best_streak, pr.streak);
      pr.stars := pr.stars || (3 - lost)::text;
      if lost = 0 and sniffs = 0 then
        pr.perfects := pr.perfects + 1;
        pr.perfect_streak := pr.perfect_streak + 1;
        pr.best_perfect := greatest(pr.best_perfect, pr.perfect_streak);
      else
        pr.perfect_streak := 0;
      end if;
    else
      pr.losses := pr.losses + 1;
      pr.streak := 0;
      pr.perfect_streak := 0;
    end if;
    if jsonb_typeof(r -> 'dogs') = 'array' then
      for b in select jsonb_array_elements_text(r -> 'dogs') loop
        n := n + 1;
        exit when n > 12;
        if b ~ '^[a-z]{2,16}$' then
          pr.dogs := jsonb_set(pr.dogs, array[b], to_jsonb(coalesce((pr.dogs ->> b)::int, 0) + 1));
        end if;
      end loop;
    end if;
    update dogdoku_progress set level = pr.level, plays = pr.plays, wins = pr.wins, losses = pr.losses,
      perfects = pr.perfects, streak = pr.streak, best_streak = pr.best_streak, perfect_streak = pr.perfect_streak,
      best_perfect = pr.best_perfect, stars = pr.stars, dogs = pr.dogs, updated_at = now()
    where player_id = me;
  end if;
  return dogdoku_progress_json(me);
end $$;

-- ---------------------------------------------------------------- leaderboard (used by stats/)
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.dogdoku_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestStreak')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name,
      'games', pr.plays, 'wins', pr.wins,
      'winPct', round(100.0 * pr.wins / nullif(pr.plays, 0), 1),
      'level', pr.level - 1, 'streak', pr.streak, 'bestStreak', pr.best_streak,
      'perfects', pr.perfects, 'bestPerfect', pr.best_perfect,
      'breeds', (select count(*) from jsonb_object_keys(pr.dogs))) as x
    from dogdoku_progress pr join pinochle_players pl on pl.id = pr.player_id
    where pr.plays > 0
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.dogdoku_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(dogdoku_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.dogdoku_leaderboard_all() from public, anon, authenticated;

revoke all on function public.dogdoku_report(jsonb) from public, anon;
grant execute on function public.dogdoku_report(jsonb) to authenticated;
revoke all on function public.dogdoku_my_progress() from public, anon;
grant execute on function public.dogdoku_my_progress() to authenticated;
revoke all on function public.dogdoku_progress_json(uuid) from public, anon, authenticated;  -- only used inside the database
grant execute on function public.dogdoku_leaderboard() to anon, authenticated;

-- ---------------------------------------------------------------- ⏱️ my best time on each Dog Path level
-- (added later: run this file again to get it; until then the game keeps best times on the device only)
-- { "<level>": seconds } from the signed-in player's own wins.
create or replace function public.dogdoku_my_best()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(level::text, best), '{}'::jsonb)
  from (select level, min(seconds) as best from dogdoku_results
        where player_id = auth.uid() and won and seconds > 0 group by level) t;
$$;
revoke all on function public.dogdoku_my_best() from public, anon;
grant execute on function public.dogdoku_my_best() to authenticated;

-- ---------------------------------------------------------------- how many players have beaten a level
-- (added later: run this file again to get it; the game hides the counts until it exists)
-- solved: players past this level; players: everyone who has played the Dog Path.
create or replace function public.dogdoku_level_info(p_level int)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'solved', count(*) filter (where level > p_level),
    'players', count(*))
  from dogdoku_progress where plays > 0;
$$;
grant execute on function public.dogdoku_level_info(int) to anon, authenticated;
