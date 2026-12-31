-- 🖐️ Daily Five: daily results, streaks, averages and medals on the player's account, and the blind challenges.
-- Uses the shared accounts (pinochle_players), jg_can_see(), the medals (stats/supabase/medals.sql) and take-your-time games
-- (stats/supabase/async_games.sql), so those come first; run stats/supabase/bricks.sql again after it. Safe to run again.
-- Word #1 is Dec 28, 2026: keep daily_five_today() in step with START in daily-five/day.js.

-- Finished daily words. Only changes when one is finished, so the medal check runs only then.
create table if not exists public.daily_five_progress (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  days jsonb not null default '{}'::jsonb,   -- {word number: guesses (1-6), or 7 when it wasn't found}, played on its own day
  plays int not null default 0,              -- these are worked out from days by daily_five_save()
  wins int not null default 0,
  guesses int not null default 0,            -- all of them added up (a miss is 7): guesses / plays is the average
  quick int not null default 0,              -- found in 3 or fewer
  best_streak int not null default 0,
  updated_at timestamptz not null default now()
);
-- Today's word in the middle (or done), as {n, tries}
create table if not exists public.daily_five_boards (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  cur jsonb,
  updated_at timestamptz not null default now()
);
alter table public.daily_five_progress enable row level security;
alter table public.daily_five_boards enable row level security;
revoke all on public.daily_five_progress, public.daily_five_boards from anon, authenticated;

create or replace function public.daily_five_today() returns int language sql stable set search_path = '' as $$
  select ((now() at time zone 'utc')::date - date '2026-12-28') + 1
$$;
-- A list of up to 6 five-letter words
create or replace function public.daily_five_tries_ok(t jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case when jsonb_typeof(t) = 'array' and length(t::text) < 100 then jsonb_array_length(t) <= 6 and t::text ~ '^\[("[a-z]{5}"(, )?)*\]$' else false end, false)
$$;
create or replace function public.daily_five_load() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('days', coalesce(p.days, '{}'::jsonb), 'cur', b.cur)
  from (select auth.uid() as id) me
  left join public.daily_five_progress p on p.player_id = me.id
  left join public.daily_five_boards b on b.player_id = me.id
  where me.id is not null
$$;
-- Save. A day's first result stays, and the board that is further along wins, so two devices never undo each other.
-- A day's result must come in on its day (time zones and a late connection get two days more). Gives back what the account has now.
create or replace function public.daily_five_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); t int := public.daily_five_today(); pr public.daily_five_progress%rowtype; bo public.daily_five_boards%rowtype;
  d jsonb; c jsonb := nullif(p -> 'cur', 'null'::jsonb); r record;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'not signed in'; end if;
  if jsonb_typeof(p -> 'days') is distinct from 'object' or length(p::text) > 60000
    or (c is not null and not coalesce((c ->> 'n') ~ '^[1-9]\d{0,4}$' and public.daily_five_tries_ok(c -> 'tries'), false)) then raise exception 'bad save'; end if;
  if c is not null then c := jsonb_build_object('n', (c ->> 'n')::int, 'tries', c -> 'tries'); end if;
  insert into public.daily_five_progress (player_id) values (me) on conflict do nothing;
  insert into public.daily_five_boards (player_id) values (me) on conflict do nothing;
  select * into pr from public.daily_five_progress where player_id = me for update;
  select * into bo from public.daily_five_boards where player_id = me for update;
  d := pr.days;
  for r in select key, value from jsonb_each_text(p -> 'days') loop
    if r.key !~ '^[1-9]\d{0,4}$' or r.value !~ '^[1-7]$' or d ? r.key then continue; end if;
    if r.key::int between t - 3 and t + 1 then d := d || jsonb_build_object(r.key, r.value::int); end if;
  end loop;
  if d <> pr.days then
    update public.daily_five_progress set days = d, updated_at = now(),
      plays = (select count(*) from jsonb_object_keys(d)),
      wins = (select count(*) from jsonb_each_text(d) where value::int < 7),
      guesses = (select sum(value::int) from jsonb_each_text(d)),
      quick = (select count(*) from jsonb_each_text(d) where value::int <= 3),
      -- days found in a row: number minus its place in the list is the same all along a run
      best_streak = coalesce((select max(k) from (select count(*) as k from (
        select key::int - row_number() over (order by key::int) as run from jsonb_each_text(d) where value::int < 7) x group by run) y), 0)
    where player_id = me;
  end if;
  if c is null or (c ->> 'n')::int > t + 1 or (bo.cur is not null and ((bo.cur ->> 'n')::int, jsonb_array_length(bo.cur -> 'tries')) > ((c ->> 'n')::int, jsonb_array_length(c -> 'tries'))) then c := bo.cur; end if;
  if c is distinct from bo.cur then update public.daily_five_boards set cur = c, updated_at = now() where player_id = me; end if;
  return jsonb_build_object('days', d, 'cur', c);
end $$;

-- Guests' results, only so they're in the day's numbers: no names, no account, no device. A one-time random number makes sending
-- twice count once, and it's taken back when the account they sign in to has the result. After a few days they're added up and deleted.
create table if not exists public.daily_five_guests (id uuid primary key, n int not null, v int not null check (v between 1 and 7));
create index if not exists daily_five_guests_n on public.daily_five_guests (n);
create table if not exists public.daily_five_guest_days (n int primary key, played int not null default 0, solved int not null default 0, guesses int not null default 0);
alter table public.daily_five_guests enable row level security;
alter table public.daily_five_guest_days enable row level security;
revoke all on public.daily_five_guests, public.daily_five_guest_days from anon, authenticated;
create or replace function public.daily_five_guest(p_id uuid, p_n int, p_v int) returns void language plpgsql security definer set search_path = '' as $$
declare t int := public.daily_five_today();
begin
  if p_id is null or p_n is null or p_v is null or p_n < 1 or p_n < t - 3 or p_n > t + 1 or p_v not between 1 and 7 then return; end if;
  if (select count(*) from public.daily_five_guests where n = p_n) >= 20000 then return; end if;   -- nobody can fill the database
  insert into public.daily_five_guests (id, n, v) values (p_id, p_n, p_v) on conflict do nothing;
  with gone as (delete from public.daily_five_guests where n < t - 3 returning n, v)
  insert into public.daily_five_guest_days as d (n, played, solved, guesses)
    select n, count(*), count(*) filter (where v < 7), sum(v) from gone group by n
  on conflict (n) do update set played = d.played + excluded.played, solved = d.solved + excluded.solved, guesses = d.guesses + excluded.guesses;
end $$;
create or replace function public.daily_five_guest_undo(p_id uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.daily_five_guests where id = p_id
$$;
-- How everyone did on one day's word, accounts and guests together: only numbers. mine: my own account's result, or null.
create or replace function public.daily_five_day(p_n int) returns jsonb language sql stable security definer set search_path = '' as $$
  with a as (select player_id, (days ->> p_n::text)::int as v from public.daily_five_progress where days ? p_n::text),
    x as (select count(*) as played, count(*) filter (where v < 7) as solved, coalesce(sum(v), 0) as guesses from a
      union all select count(*), count(*) filter (where v < 7), coalesce(sum(v), 0) from public.daily_five_guests where n = p_n
      union all select played, solved, guesses from public.daily_five_guest_days where n = p_n)
  select jsonb_build_object('played', sum(played), 'solved', sum(solved), 'avg', round(sum(guesses)::numeric / nullif(sum(played), 0), 2), 'mine', (select v from a where player_id = auth.uid())) from x
$$;
-- 📊 Compare: me and my friends with our averages, and everyone's average with no names (only once 5 people are in it)
create or replace function public.daily_five_compare() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'games', p.plays, 'avg', round(p.guesses::numeric / p.plays, 2)) order by p.guesses::numeric / p.plays, p.plays desc), '[]'::jsonb)
      from public.daily_five_progress p join public.pinochle_players pl on pl.id = p.player_id where p.plays > 0 and (pl.id = auth.uid() or public.jg_can_see(pl.id))),
    'site', (select case when count(*) >= 5 then round(sum(guesses)::numeric / sum(plays), 2) end from public.daily_five_progress where plays > 0)) end
$$;

-- ---------------------------------------------------------------- 📬 challenges (daily-five/duel.js)
-- One row in jg_async_games: state { v: 1, w: [five words], c: [words each has finished] }, and once both have finished everything,
-- r: [[{ n, t, g }, { n, t, g }] for each word] (guesses, a miss is 7; milliseconds; the guesses). Until then the other player's
-- results are only in this table, which the page can't read, so it really is blind. Both can play at the same time.
create table if not exists public.daily_five_duels (
  game_id uuid not null references public.jg_async_games (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  plays jsonb not null default '[]'::jsonb,   -- one for each word started: { s: when, g: [guesses], t: milliseconds once finished }
  primary key (game_id, player_id)
);
alter table public.daily_five_duels enable row level security;
revoke all on public.daily_five_duels from anon, authenticated;
-- 📏 Rules a challenge can have (state.o, picked by whoever sent it; the same as rules in daily-five/engine.js):
--   o.s 🔒 Possible words only: each guess has to be a word that could still be the answer, after the guesses before it.
--   o.c 🎯 Close counts: a guess one letter off finishes the word as solved, if it could still have been the answer.
-- marks() in engine.js, the same way: 2 right spot, 1 wrong spot, 0 not in it, right spots first
create or replace function public.daily_five_marks(g text, w text) returns int[] language plpgsql immutable set search_path = '' as $$
declare m int[] := array[0, 0, 0, 0, 0]; lft text := ''; p int;
begin
  for i in 1 .. 5 loop if substr(g, i, 1) = substr(w, i, 1) then m[i] := 2; else lft := lft || substr(w, i, 1); end if; end loop;
  for i in 1 .. 5 loop if m[i] = 0 then p := strpos(lft, substr(g, i, 1)); if p > 0 then m[i] := 1; lft := overlay(lft placing '' from p for 1); end if; end if; end loop;
  return m;
end $$;
-- Could g still be the word w, after the guesses in prev?
create or replace function public.daily_five_fits(g text, prev jsonb, w text) returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_array_elements_text(prev) t where public.daily_five_marks(t, g) is distinct from public.daily_five_marks(t, w))
$$;
create or replace function public.daily_five_close(g text, prev jsonb, w text) returns boolean language sql immutable set search_path = '' as $$
  select g <> w and (select count(*) from generate_series(1, 5) i where substr(g, i, 1) <> substr(w, i, 1)) = 1 and public.daily_five_fits(g, prev, w)
$$;
-- p_n: the word I'm on (0 to 4), p_tries: my guesses so far ([] starts it, and its clock), p_ms: my clock when it ended.
-- With only p_id it just looks. Gives back { game, mine: my own plays }.
create or replace function public.daily_five_duel(p_id uuid, p_n int default null, p_tries jsonb default null, p_ms int default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; mine jsonb; theirs jsonb; pl jsonb; old jsonb; done int; ms bigint; nowms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  st jsonb; r jsonb; a int[]; b bigint[]; w int; nm text;
  fit_only boolean; close_ok boolean; word text; len int; prev jsonb; gs text; hit boolean := false;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from public.jg_async_games where id = p_id and game = 'daily-five' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'w') is distinct from 'array' or jsonb_array_length(g.state -> 'w') <> 5 then raise exception 'That challenge isn''t here any more.'; end if;
  k := array_position(g.players, me) - 1;
  insert into public.daily_five_duels (game_id, player_id) values (p_id, me) on conflict do nothing;
  select plays into mine from public.daily_five_duels where game_id = p_id and player_id = me;
  if p_n is null or g.status <> 'active' then return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine); end if;
  if p_n not between 0 and 4 or not public.daily_five_tries_ok(p_tries) then raise exception 'bad guess'; end if;
  fit_only := g.state #>> '{o,s}' = 'true'; close_ok := g.state #>> '{o,c}' = 'true'; word := g.state -> 'w' ->> p_n; len := jsonb_array_length(p_tries);
  select count(*) into done from jsonb_array_elements(mine) x where x ? 't';
  if p_n = done then
    if jsonb_array_length(mine) = p_n then mine := mine || jsonb_build_array(jsonb_build_object('s', nowms, 'g', '[]'::jsonb)); end if;
    pl := mine -> p_n; old := pl -> 'g';
    -- guesses can only be added, never taken back
    if jsonb_array_length(p_tries) >= jsonb_array_length(old) and not exists (select 1 from jsonb_array_elements(old) with ordinality o (v, i) where o.v is distinct from p_tries -> (o.i::int - 1)) then
      -- 📏 the challenge's rules: a guess that solves it (the word, or 🎯 close) must be the last one, and 🔒 each new one must fit
      for i in 0 .. len - 1 loop
        gs := p_tries ->> i; select coalesce(jsonb_agg(v order by o), '[]'::jsonb) into prev from jsonb_array_elements(p_tries) with ordinality x (v, o) where o <= i;
        if i >= jsonb_array_length(old) and fit_only and not public.daily_five_fits(gs, prev, word) then raise exception 'That guess doesn''t fit what you already know.'; end if;
        hit := gs = word or (close_ok and public.daily_five_close(gs, prev, word));
        if hit and i < len - 1 then raise exception 'bad guess'; end if;
      end loop;
      pl := pl || jsonb_build_object('g', p_tries);
      if hit or len = 6 then
        ms := greatest(1, least(nowms - (pl ->> 's')::bigint, coalesce(greatest(p_ms, 1), 2147483647), 86400000));
        pl := pl || jsonb_build_object('t', ms, 'n', case when hit then len else 7 end);
        if hit and p_tries ->> -1 <> word then pl := pl || jsonb_build_object('k', true); end if;   -- 🎯 solved by being close
      end if;
      mine := jsonb_set(mine, array[p_n::text], pl);
      update public.daily_five_duels set plays = mine where game_id = p_id and player_id = me;
      if pl ? 't' then
        st := jsonb_set(jsonb_set(g.state, '{c}', case when jsonb_typeof(g.state -> 'c') = 'array' and jsonb_array_length(g.state -> 'c') = 2 then g.state -> 'c' else '[0, 0]'::jsonb end), array['c', k::text], to_jsonb(p_n + 1));
        select plays into theirs from public.daily_five_duels where game_id = p_id and player_id = g.players[2 - k];
        select name into nm from public.pinochle_players where id = me;
        if p_n < 4 then update public.jg_async_games set state = st, version = version + 1, updated_at = now() where id = p_id returning * into g;
        elsif (select count(*) from jsonb_array_elements(coalesce(theirs, '[]'::jsonb)) x where x ? 't') < 5 then
          update public.jg_async_games set state = st, version = version + 1, updated_at = now(), last_mover = me, turn = g.players[2 - k], summary = left(coalesce(nm, 'Your friend') || ' finished all 5 words.', 200) where id = p_id returning * into g;
        else
          select jsonb_agg(case when k = 0 then jsonb_build_array(m - 's', t - 's') else jsonb_build_array(t - 's', m - 's') end order by i) into r
            from (select mine -> i as m, theirs -> i as t, i from generate_series(0, 4) i) x;
          select array[sum((x -> 0 ->> 'n')::int), sum((x -> 1 ->> 'n')::int)], array[sum((x -> 0 ->> 't')::bigint), sum((x -> 1 ->> 't')::bigint)] into a, b from jsonb_array_elements(r) x;
          w := case when a[1] <> a[2] then case when a[1] < a[2] then 1 else 2 end when b[1] = b[2] then 0 when b[1] < b[2] then 1 else 2 end;
          update public.jg_async_games set state = st || jsonb_build_object('r', r), version = version + 1, updated_at = now(), last_mover = me, status = 'done', turn = null,
            winners = case when w = 0 then g.players else array[g.players[w]] end, summary = 'Your five-word challenge is finished!' where id = p_id returning * into g;
        end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine);
end $$;

revoke all on function public.daily_five_marks(text, text), public.daily_five_fits(text, jsonb, text), public.daily_five_close(text, jsonb, text) from public, anon, authenticated;
revoke all on function public.daily_five_guest(uuid, int, int), public.daily_five_guest_undo(uuid), public.daily_five_day(int), public.daily_five_compare(), public.daily_five_duel(uuid, int, jsonb, int) from public, anon, authenticated;
grant execute on function public.daily_five_guest(uuid, int, int), public.daily_five_guest_undo(uuid), public.daily_five_day(int) to anon, authenticated;
grant execute on function public.daily_five_compare(), public.daily_five_duel(uuid, int, jsonb, int) to authenticated;

-- ---------------------------------------------------------------- leaderboard (used by stats/, groups and medals)
-- avg is text, so the trophies (which look for the highest number) leave it out: here lower is better
create or replace function public.daily_five_leaderboard_all() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'avg')::numeric), '[]'::jsonb)
  from (select jsonb_build_object('id', pl.id, 'name', pl.name, 'games', pr.plays, 'wins', pr.wins, 'winPct', round(100.0 * pr.wins / pr.plays, 1),
      'avg', round(pr.guesses::numeric / pr.plays, 2)::text, 'bestStreak', pr.best_streak, 'quick', pr.quick) as x
    from public.daily_five_progress pr join public.pinochle_players pl on pl.id = pr.player_id where pr.plays > 0) s
$$;
create or replace function public.daily_five_leaderboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(public.daily_five_leaderboard_all()) with ordinality as t(x, n)
  where public.jg_can_see((x ->> 'id')::uuid)
$$;
revoke all on function public.daily_five_today(), public.daily_five_tries_ok(jsonb), public.daily_five_leaderboard_all(), public.daily_five_load(), public.daily_five_save(jsonb), public.daily_five_leaderboard() from public, anon, authenticated;
grant execute on function public.daily_five_load(), public.daily_five_save(jsonb) to authenticated;
grant execute on function public.daily_five_leaderboard() to anon, authenticated;

-- ---------------------------------------------------------------- medals (also in stats/supabase/medals.sql; keep both the same)
insert into public.jg_medal_defs (id, game, fn, field, min, name, ico, need, tier, sort)
select 'dailyfive.' || field || '.' || min, 'dailyfive', 'daily_five_leaderboard', field, min, name, ico, need, tier, sort from (values
  ('dailyfive', 'bestStreak', 3, 'High Three', '🔥', 'Solve Daily Five 3 days in a row', 1, 1),
  ('dailyfive', 'bestStreak', 7, 'Seven-Day Speller', '🔥', 'Solve Daily Five 7 days in a row', 2, 2),
  ('dailyfive', 'bestStreak', 30, 'Month of Words', '🔥', 'Solve Daily Five 30 days in a row', 3, 3),
  ('dailyfive', 'bestStreak', 100, 'Unstoppable', '🔥', 'Solve Daily Five 100 days in a row', 4, 4),
  ('dailyfive', 'wins', 1, 'High Five', '🖐️', 'Solve a Daily Five word on its day', 1, 5),
  ('dailyfive', 'wins', 10, 'Word Finder', '🖐️', 'Solve 10 Daily Five words', 1, 6),
  ('dailyfive', 'wins', 50, 'Word Wizard', '🖐️', 'Solve 50 Daily Five words', 2, 7),
  ('dailyfive', 'wins', 100, 'Hundred Words', '🖐️', 'Solve 100 Daily Five words', 3, 8),
  ('dailyfive', 'quick', 1, 'Quick Thinker', '⚡', 'Solve Daily Five in 3 guesses or fewer', 1, 9),
  ('dailyfive', 'quick', 10, 'Lightning Brain', '⚡', 'Solve 10 Daily Five words in 3 guesses or fewer', 2, 10),
  ('dailyfive', 'quick', 50, 'Mind Reader', '⚡', 'Solve 50 Daily Five words in 3 guesses or fewer', 4, 11)
) as m (game, field, min, name, ico, need, tier, sort)
on conflict (id) do update set field = excluded.field, min = excluded.min, name = excluded.name, ico = excluded.ico, need = excluded.need, tier = excluded.tier, sort = excluded.sort;
drop trigger if exists jg_medals on public.daily_five_progress;
create constraint trigger jg_medals after insert or update on public.daily_five_progress
  deferrable initially deferred for each row execute function public.jg_medal_trigger('dailyfive');
