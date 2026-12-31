-- 🧩 Daily Fours: results, streaks and medals on the player's account, one small row per player in each table.
-- Uses the shared accounts (pinochle_players), jg_can_see() and the medals (stats/supabase/medals.sql), so those come first.
-- The page can only call daily_fours_load(), daily_fours_save(), daily_fours_day(), daily_fours_friends(), daily_fours_guest(), daily_fours_guest_undo() and daily_fours_leaderboard(). Safe to run again.
-- Puzzle #1 is Dec 27, 2026: keep daily_fours_today() in step with START in daily-fours/engine.js.

-- Finished puzzles. Only changes when a puzzle is finished, so the medal check runs only then.
create table if not exists public.daily_fours_progress (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  days jsonb not null default '{}'::jsonb,   -- {puzzle number: mistakes (0-3), or -1 for not solved}, played on its own day
  old jsonb not null default '{}'::jsonb,    -- the same for past puzzles (the best try)
  plays int not null default 0,              -- worked out from days and old by daily_fours_save()
  wins int not null default 0,
  perfects int not null default 0,
  best_streak int not null default 0,
  caught_up int not null default 0,          -- past puzzles solved
  updated_at timestamptz not null default now()
);
-- Puzzles on the board: today's (finished or not) and a past one in the middle, as {n, tries}
create table if not exists public.daily_fours_boards (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  cur jsonb,
  past jsonb,
  updated_at timestamptz not null default now()
);
alter table public.daily_fours_progress enable row level security;
alter table public.daily_fours_boards enable row level security;
revoke all on public.daily_fours_progress, public.daily_fours_boards from anon, authenticated;

create or replace function public.daily_fours_today() returns int language sql stable set search_path = '' as $$
  select ((now() at time zone 'utc')::date - date '2026-12-27') + 1
$$;
create or replace function public.daily_fours_load() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('days', coalesce(p.days, '{}'::jsonb), 'old', coalesce(p.old, '{}'::jsonb), 'cur', b.cur, 'past', b.past)
  from (select auth.uid() as id) me
  left join public.daily_fours_progress p on p.player_id = me.id
  left join public.daily_fours_boards b on b.player_id = me.id
  where me.id is not null
$$;
-- A board is null or {n, tries: up to 7 guesses of 4 words}
create or replace function public.daily_fours_board_ok(b jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(b is null or (jsonb_typeof(b) = 'object' and length(b::text) < 1500 and (b ->> 'n') ~ '^[1-9]\d{0,4}$'
    and case when jsonb_typeof(b -> 'tries') = 'array' then jsonb_array_length(b -> 'tries') <= 7 else false end), false)
$$;
-- Save. What the account already has always stays: a day's first result counts, a past puzzle keeps its best, and the
-- board that is further along wins, so two devices never undo each other. Gives back what the account has now.
-- A day's result must come in on its day (time zones and a late connection get two days more), or it counts as a past puzzle.
create or replace function public.daily_fours_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); t int := public.daily_fours_today();
  pr public.daily_fours_progress%rowtype; bo public.daily_fours_boards%rowtype;
  d jsonb; o jsonb; c jsonb := nullif(p -> 'cur', 'null'::jsonb); pa jsonb := nullif(p -> 'past', 'null'::jsonb); r record; v int;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'not signed in'; end if;
  if jsonb_typeof(p -> 'days') is distinct from 'object' or jsonb_typeof(p -> 'old') is distinct from 'object' or length(p::text) > 100000
    or not public.daily_fours_board_ok(c) or not public.daily_fours_board_ok(pa) then raise exception 'bad save'; end if;
  insert into public.daily_fours_progress (player_id) values (me) on conflict do nothing;
  insert into public.daily_fours_boards (player_id) values (me) on conflict do nothing;
  select * into pr from public.daily_fours_progress where player_id = me for update;
  select * into bo from public.daily_fours_boards where player_id = me for update;
  d := pr.days; o := pr.old;
  for r in select key, value, 1 as own from jsonb_each_text(p -> 'days') union all select key, value, 0 from jsonb_each_text(p -> 'old') loop
    if r.key !~ '^[1-9]\d{0,4}$' or r.value !~ '^(-1|[0-3])$' or r.key::int > t + 1 then continue; end if;
    v := r.value::int;
    if r.own = 1 and d ? r.key then continue; end if;
    if r.own = 1 and r.key::int >= t - 3 then d := d || jsonb_build_object(r.key, v);
    elsif not (o ? r.key) or (o ->> r.key)::int < 0 or (v >= 0 and v < (o ->> r.key)::int) then o := o || jsonb_build_object(r.key, v); end if;
  end loop;
  if d <> pr.days or o <> pr.old then
    update public.daily_fours_progress set days = d, old = o, updated_at = now(),
      plays = (select count(*) from jsonb_object_keys(d)),
      wins = (select count(*) from jsonb_each_text(d) where value::int >= 0),
      perfects = (select count(*) from jsonb_each_text(d) where value::int = 0),
      caught_up = (select count(*) from jsonb_each_text(o) where value::int >= 0),
      -- days solved in a row: number minus its place in the list is the same all along a run
      best_streak = coalesce((select max(k) from (select count(*) as k from (
        select key::int - row_number() over (order by key::int) as run from jsonb_each_text(d) where value::int >= 0) x group by run) y), 0)
    where player_id = me;
  end if;
  -- the later day's board, or on the same day the one with more guesses
  if c is null or (c ->> 'n')::int > t + 1 or (bo.cur is not null and ((bo.cur ->> 'n')::int, jsonb_array_length(bo.cur -> 'tries')) > ((c ->> 'n')::int, jsonb_array_length(c -> 'tries'))) then c := bo.cur; end if;
  update public.daily_fours_boards set cur = c, past = pa, updated_at = now() where player_id = me;
  return jsonb_build_object('days', d, 'old', o, 'cur', c, 'past', pa);
end $$;

-- Guests' results, only so they're in the day's numbers below: no names, no account, no device. A result comes with a one-time
-- random number, so sending it twice counts once, and it's taken back when the player signs in and their account has the
-- result. After a few days the rows are added up into one row a day and deleted.
create table if not exists public.daily_fours_guests (
  id uuid primary key,
  n int not null,
  v int not null check (v between -1 and 3)
);
create index if not exists daily_fours_guests_n on public.daily_fours_guests (n);
create table if not exists public.daily_fours_guest_days (
  n int primary key,
  played int not null default 0,
  solved int not null default 0,
  perfect int not null default 0
);
alter table public.daily_fours_guests enable row level security;
alter table public.daily_fours_guest_days enable row level security;
revoke all on public.daily_fours_guests, public.daily_fours_guest_days from anon, authenticated;
create or replace function public.daily_fours_guest(p_id uuid, p_n int, p_v int) returns void language plpgsql security definer set search_path = '' as $$
declare t int := public.daily_fours_today();
begin
  if p_id is null or p_n is null or p_v is null or p_n < 1 or p_n < t - 3 or p_n > t + 1 or p_v not between -1 and 3 then return; end if;
  -- a limit, so nobody can fill the database with made-up results
  if (select count(*) from public.daily_fours_guests where n = p_n) >= 20000 then return; end if;
  insert into public.daily_fours_guests (id, n, v) values (p_id, p_n, p_v) on conflict do nothing;
  with gone as (delete from public.daily_fours_guests where n < t - 3 returning n, v)
  insert into public.daily_fours_guest_days as d (n, played, solved, perfect)
    select n, count(*), count(*) filter (where v >= 0), count(*) filter (where v = 0) from gone group by n
  on conflict (n) do update set played = d.played + excluded.played, solved = d.solved + excluded.solved, perfect = d.perfect + excluded.perfect;
end $$;
create or replace function public.daily_fours_guest_undo(p_id uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.daily_fours_guests where id = p_id
$$;

-- How everyone did on one day's puzzle, played on its own day, accounts and guests together: only numbers, no names.
-- played: finished it, solved or not. mine: my own account's result, or null.
create or replace function public.daily_fours_day(p_n int) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('played', a.played + g.played + coalesce(o.played, 0), 'solved', a.solved + g.solved + coalesce(o.solved, 0),
    'perfect', a.perfect + g.perfect + coalesce(o.perfect, 0), 'mine', a.mine)
  from (select count(*) as played, count(*) filter (where v >= 0) as solved, count(*) filter (where v = 0) as perfect, max(v) filter (where player_id = auth.uid()) as mine
      from (select player_id, (days ->> p_n::text)::int as v from public.daily_fours_progress where days ? p_n::text) x) a
    cross join (select count(*) as played, count(*) filter (where v >= 0) as solved, count(*) filter (where v = 0) as perfect from public.daily_fours_guests where n = p_n) g
    left join public.daily_fours_guest_days o on o.n = p_n
$$;
revoke all on function public.daily_fours_guest(uuid, int, int), public.daily_fours_guest_undo(uuid), public.daily_fours_day(int) from public, anon, authenticated;
grant execute on function public.daily_fours_guest(uuid, int, int), public.daily_fours_guest_undo(uuid), public.daily_fours_day(int) to anon, authenticated;

-- 👥 How I and my friends (jg_can_see) did on one day's puzzle, played on its own day: names and mistakes (0-3, or -1 for not
-- solved), solved first and fewest mistakes first. Only for someone signed in; the page shows it once they've finished that day.
create or replace function public.daily_fours_friends(p_n int) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else coalesce((select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'v', x.v, 'me', pl.id = auth.uid())
      order by x.v < 0, x.v, pl.id <> auth.uid(), pl.name)
    from (select player_id, (days ->> p_n::text)::int as v from public.daily_fours_progress where days ? p_n::text) x
    join public.pinochle_players pl on pl.id = x.player_id
    where pl.id = auth.uid() or public.jg_can_see(pl.id)), '[]'::jsonb) end
$$;
revoke all on function public.daily_fours_friends(int) from public, anon, authenticated;
grant execute on function public.daily_fours_friends(int) to authenticated;

-- ---------------------------------------------------------------- leaderboard (used by stats/, groups and medals)
create or replace function public.daily_fours_leaderboard_all() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestStreak')::int desc), '[]'::jsonb)
  from (select jsonb_build_object('id', pl.id, 'name', pl.name, 'games', pr.plays, 'wins', pr.wins,
      'winPct', round(100.0 * pr.wins / nullif(pr.plays, 0), 1), 'bestStreak', pr.best_streak, 'perfects', pr.perfects, 'caughtUp', pr.caught_up) as x
    from public.daily_fours_progress pr join public.pinochle_players pl on pl.id = pr.player_id where pr.plays > 0 or pr.caught_up > 0) s
$$;
create or replace function public.daily_fours_leaderboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(public.daily_fours_leaderboard_all()) with ordinality as t(x, n)
  where public.jg_can_see((x ->> 'id')::uuid)
$$;
revoke all on function public.daily_fours_today(), public.daily_fours_board_ok(jsonb), public.daily_fours_leaderboard_all(), public.daily_fours_load(), public.daily_fours_save(jsonb), public.daily_fours_day(int), public.daily_fours_leaderboard() from public, anon, authenticated;
grant execute on function public.daily_fours_load(), public.daily_fours_save(jsonb) to authenticated;
grant execute on function public.daily_fours_leaderboard(), public.daily_fours_day(int) to anon, authenticated;

-- ---------------------------------------------------------------- medals (also in stats/supabase/medals.sql; keep both the same)
insert into public.jg_medal_defs (id, game, fn, field, min, name, ico, need, tier, sort)
select 'dailyfours.' || field || '.' || min, 'dailyfours', 'daily_fours_leaderboard', field, min, name, ico, need, tier, sort from (values
  ('dailyfours', 'bestStreak', 3, 'Warming Up', '🔥', 'Solve Daily Fours 3 days in a row', 1, 1),
  ('dailyfours', 'bestStreak', 7, 'Whole Week', '🔥', 'Solve Daily Fours 7 days in a row', 2, 2),
  ('dailyfours', 'bestStreak', 14, 'Two Weeks Strong', '🔥', 'Solve Daily Fours 14 days in a row', 2, 3),
  ('dailyfours', 'bestStreak', 30, 'Month Master', '🔥', 'Solve Daily Fours 30 days in a row', 3, 4),
  ('dailyfours', 'bestStreak', 100, 'Hundred-Day Hero', '🔥', 'Solve Daily Fours 100 days in a row', 4, 5),
  ('dailyfours', 'wins', 1, 'First Fours', '🧩', 'Solve a Daily Fours puzzle on its day', 1, 6),
  ('dailyfours', 'wins', 10, 'Group Thinker', '🧩', 'Solve 10 Daily Fours puzzles on their day', 1, 7),
  ('dailyfours', 'wins', 50, 'Super Sorter', '🧩', 'Solve 50 Daily Fours puzzles on their day', 2, 8),
  ('dailyfours', 'wins', 100, 'Fours Legend', '🧩', 'Solve 100 Daily Fours puzzles on their day', 3, 9),
  ('dailyfours', 'perfects', 1, 'Not One Mistake', '💯', 'Solve the day''s puzzle with no mistakes', 1, 10),
  ('dailyfours', 'perfects', 10, 'Sharp as a Tack', '💯', 'Solve 10 daily puzzles with no mistakes', 2, 11),
  ('dailyfours', 'perfects', 50, 'Mastermind', '💯', 'Solve 50 daily puzzles with no mistakes', 4, 12),
  ('dailyfours', 'caughtUp', 10, 'Time Traveler', '📅', 'Solve 10 past Daily Fours puzzles', 1, 13)
) as m (game, field, min, name, ico, need, tier, sort)
on conflict (id) do update set field = excluded.field, min = excluded.min, name = excluded.name, ico = excluded.ico, need = excluded.need, tier = excluded.tier, sort = excluded.sort;
drop trigger if exists jg_medals on public.daily_fours_progress;
create constraint trigger jg_medals after insert or update on public.daily_fours_progress
  deferrable initially deferred for each row execute function public.jg_medal_trigger('dailyfours');
