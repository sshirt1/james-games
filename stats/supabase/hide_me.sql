-- James Games: 🙈 "Hide me from the Leaderboard".
-- A signed-in player can turn on "Hide me" (⚙️ Account on the home page). Then their name
-- leaves the 🏆 Leaderboard and every game's 📊 Stats lists for everyone else (they still see themselves), and other
-- people can't open their stats. Games they played still count for them, and for medals.
--
-- This file puts the switch in and updates every game's leaderboard and stats functions to respect it. The same
-- changes are in each game's own SQL file, so running those again later keeps it.
-- Needs pinochle/supabase/pinochle.sql and every game's SQL file (they define the summary functions used below).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.
-- 🙈 "Hide me from the Leaderboard": a player can keep their name off the Leaderboard and other people's 📊 Stats.
alter table public.pinochle_players add column if not exists hidden boolean not null default false;
-- True when p asked to be hidden and isn't the signed-in player (who always sees themselves).
create or replace function public.jg_hidden_from_me(p uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p is not null and p is distinct from auth.uid() and coalesce((select hidden from pinochle_players where id = p), false);
$$;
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

-- pinochle/supabase/pinochle.sql
create or replace function public.pinochle_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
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
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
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

-- pinochle/supabase/pinochle.sql
create or replace function public.pinochle_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (select jsonb_build_object('id', id, 'name', name) || pinochle_summary(id) as x from pinochle_players where not hidden or id = auth.uid()) s;
$$;

-- bingo/supabase/bingo.sql
create or replace function public.bingo_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', bingo_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.rounds, me.firsts, me.bingos
        from bingo_game_players me join bingo_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- bingo/supabase/bingo.sql
create or replace function public.bingo_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bingos')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || bingo_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from bingo_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- capture-the-flag/supabase/capture_the_flag.sql
create or replace function public.capture_the_flag_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', capture_the_flag_summary(p),
    -- against each other signed-in person on the other side: wins and losses
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.won) as won,
          count(*) filter (where o.won) as lost
        from capture_the_flag_game_players me
        join capture_the_flag_game_players o on o.game_id = me.game_id and o.team <> me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    -- Team Battle partners
    'partners', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.won) as won
        from capture_the_flag_game_players me
        join capture_the_flag_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team = me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.size, g.ended_at, g.how, me.won, me.knockouts, me.flags,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'team', q.team, 'won', q.won) order by q.seat)
             from capture_the_flag_game_players q where q.game_id = g.id) as table
        from capture_the_flag_game_players me join capture_the_flag_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- capture-the-flag/supabase/capture_the_flag.sql
create or replace function public.capture_the_flag_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || capture_the_flag_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from capture_the_flag_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- casino/supabase/casino.sql
create or replace function public.casino_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', casino_summary(p),
    -- against each other signed-in person (not your partner): who finished ahead
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from casino_game_players me
        join casino_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team <> me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from casino_game_players q where q.game_id = g.id) as table
        from casino_game_players me join casino_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- casino/supabase/casino.sql
create or replace function public.casino_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || casino_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from casino_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- chinese-patience/supabase/chinese_patience.sql
create or replace function public.chinese_patience_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', chinese_patience_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from chinese_patience_game_players me
        join chinese_patience_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.cards_left,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'left', q.cards_left) order by q.place, q.seat)
             from chinese_patience_game_players q where q.game_id = g.id) as table
        from chinese_patience_game_players me join chinese_patience_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from chinese_patience_game_players me join chinese_patience_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- chinese-patience/supabase/chinese_patience.sql
create or replace function public.chinese_patience_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || chinese_patience_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from chinese_patience_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- dogdoku/supabase/dogdoku.sql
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
create or replace function public.dogdoku_leaderboard()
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
    where pr.plays > 0 and (not pl.hidden or pl.id = auth.uid())
  ) s;
$$;

-- doodle-telephone/supabase/doodle_telephone.sql
create or replace function public.doodle_telephone_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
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

-- doodle-telephone/supabase/doodle_telephone.sql
create or replace function public.doodle_telephone_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'favs')::int desc, (x ->> 'games')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || doodle_telephone_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from doodle_telephone_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- draw-guess/supabase/draw_guess.sql
create or replace function public.draw_guess_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', draw_guess_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from draw_guess_game_players q where q.game_id = g.id) as table
        from draw_guess_game_players me join draw_guess_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- draw-guess/supabase/draw_guess.sql
create or replace function public.draw_guess_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || draw_guess_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from draw_guess_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- family-game/supabase/family_game.sql
create or replace function public.family_game_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', family_game_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, g.questions, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from family_game_game_players q where q.game_id = g.id) as table
        from family_game_game_players me join family_game_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- family-game/supabase/family_game.sql
create or replace function public.family_game_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || family_game_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from family_game_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- franchise-frenzy/supabase/franchise_frenzy.sql
create or replace function public.franchise_frenzy_save(p_state jsonb, p_rev int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  cur franchise_frenzy_saves%rowtype;
  lvl int;
  ath int;
  fr text;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Unknown player account.'; end if;
  if jsonb_typeof(p_state) <> 'object' or octet_length(p_state::text) > 500000 then raise exception 'Bad save.'; end if;
  if coalesce(p_state ->> 'level', '') !~ '^[0-9]{1,6}$' then raise exception 'Bad level.'; end if;

  select * into cur from franchise_frenzy_saves where player_id = me for update;
  if found and coalesce(p_rev, -1) < cur.rev then
    return jsonb_build_object('ok', false, 'state', cur.state, 'rev', cur.rev);
  end if;

  lvl := (p_state ->> 'level')::int + 1;
  select count(*) into ath from jsonb_each(coalesce(p_state -> 'cards', '{}'::jsonb)) c
    where jsonb_typeof(c.value) = 'number' and (c.value #>> '{}')::numeric > 0;
  fr := left(trim(coalesce(p_state #>> '{franchise,city}', '') || ' ' || coalesce(p_state #>> '{franchise,mascot}', '')), 60);

  insert into franchise_frenzy_saves (player_id, state, level, trophies, athletes, events, event_prizes, franchise, rev, updated_at)
  values (me, p_state, lvl,
    case when (p_state ->> 'trophies') ~ '^[0-9]{1,6}$' then (p_state ->> 'trophies')::int else 0 end, ath,
    case when (p_state ->> 'eventsPlayed') ~ '^[0-9]{1,6}$' then (p_state ->> 'eventsPlayed')::int else 0 end,
    case when (p_state ->> 'eventTiers') ~ '^[0-9]{1,7}$' then (p_state ->> 'eventTiers')::int else 0 end,
    fr, 1, now())
  on conflict (player_id) do update set state = excluded.state, level = excluded.level, trophies = excluded.trophies,
    athletes = excluded.athletes, events = excluded.events, event_prizes = excluded.event_prizes, franchise = excluded.franchise,
    rev = franchise_frenzy_saves.rev + 1, updated_at = now();

  -- this event's score, for the event leaderboard
  if coalesce(p_state #>> '{event,slot}', '') ~ '^-?[0-9]{1,6}$' and coalesce(p_state #>> '{event,score}', '') ~ '^[0-9]{1,2}(\.[0-9]+)?$' then
    insert into franchise_frenzy_event_scores (slot, player_id, event, score, updated_at)
    values ((p_state #>> '{event,slot}')::int, me, left(coalesce(p_state #>> '{event,id}', ''), 20),
      least((p_state #>> '{event,score}')::numeric, 30), now())
    on conflict (slot, player_id) do update set score = excluded.score, event = excluded.event, updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'rev', (select rev from franchise_frenzy_saves where player_id = me));
end $$;

-- ---------------------------------------------------------------- leaderboard (the game's 🏆 and stats/)
-- Ranked by level. games and wins are seasons won (levels finished), like Dogdoku's levels.
create or replace function public.franchise_frenzy_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'level')::int desc, (x ->> 'athletes')::int desc, x ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name,
      'games', s.level - 1, 'wins', s.level - 1, 'level', s.level, 'trophies', s.trophies,
      'athletes', s.athletes, 'events', s.events, 'eventPrizes', s.event_prizes,
      'franchise', s.franchise, 'updatedAt', s.updated_at) as x
    from franchise_frenzy_saves s join pinochle_players pl on pl.id = s.player_id
    where (not pl.hidden or pl.id = auth.uid())
  ) t;
$$;

-- franchise-frenzy/supabase/franchise_frenzy.sql
create or replace function public.franchise_frenzy_event_leaderboard(p_slot int)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'score', e.score,
      'level', coalesce(s.level, 1), 'franchise', coalesce(s.franchise, ''))
    order by e.score desc, e.updated_at), '[]'::jsonb)
  from franchise_frenzy_event_scores e
  join pinochle_players pl on pl.id = e.player_id
  left join franchise_frenzy_saves s on s.player_id = e.player_id
  where e.slot = p_slot and (not pl.hidden or pl.id = auth.uid());
$$;

-- gem-hunt/supabase/gem_hunt.sql
create or replace function public.gem_hunt_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', gem_hunt_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.online, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from gem_hunt_game_players q where q.game_id = g.id) as table
        from gem_hunt_game_players me join gem_hunt_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- gem-hunt/supabase/gem_hunt.sql
create or replace function public.gem_hunt_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestScore')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || gem_hunt_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from gem_hunt_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- germ-patrol/supabase/germ_patrol.sql
create or replace function public.germ_patrol_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', germ_patrol_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.won, g.level, g.cures, g.turns, me.role,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'role', q.role) order by q.seat)
             from germ_patrol_game_players q where q.game_id = g.id) as team
        from germ_patrol_game_players me join germ_patrol_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- germ-patrol/supabase/germ_patrol.sql
create or replace function public.germ_patrol_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || germ_patrol_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from germ_patrol_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- island-builders/supabase/island_builders.sql
create or replace function public.island_builders_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', island_builders_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from island_builders_game_players me
        join island_builders_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.points,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'points', q.points) order by q.place, q.seat)
             from island_builders_game_players q where q.game_id = g.id) as table
        from island_builders_game_players me join island_builders_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- island-builders/supabase/island_builders.sql
create or replace function public.island_builders_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || island_builders_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from island_builders_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- letter-dash/supabase/letter_dash.sql
create or replace function public.letter_dash_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', letter_dash_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.players, me.place, me.stars,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'stars', q.stars) order by q.place, q.seat)
             from letter_dash_game_players q where q.game_id = g.id) as table
        from letter_dash_game_players me join letter_dash_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 10
      ) x), '[]'::jsonb)
  ) end;
$$;

-- letter-dash/supabase/letter_dash.sql
create or replace function public.letter_dash_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestSolo')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || letter_dash_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from letter_dash_game_players gp where gp.player_id = pl.id)
       or exists (select 1 from letter_dash_solo s where s.player_id = pl.id))
  ) s;
$$;

-- letter-lists/supabase/letter_lists.sql
create or replace function public.letter_lists_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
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

-- letter-lists/supabase/letter_lists.sql
create or replace function public.letter_lists_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || letter_lists_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from letter_lists_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- mind-match/supabase/mind_match.sql
create or replace function public.mind_match_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', mind_match_summary(p),
    -- partners: who you were on a team with, and how you did together
    'partners', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place = 1) as wins,
          coalesce(sum(me.matches), 0) as matches
        from mind_match_game_players me
        join mind_match_games g on g.id = me.game_id and g.mode = 'teams'
        join mind_match_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.team = me.team
          and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'team', q.team, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from mind_match_game_players q where q.game_id = g.id) as table
        from mind_match_game_players me join mind_match_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- mind-match/supabase/mind_match.sql
create or replace function public.mind_match_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || mind_match_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from mind_match_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- mind-meter/supabase/mind_meter.sql
create or replace function public.mind_meter_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', mind_meter_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.mode, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from mind_meter_game_players q where q.game_id = g.id) as table
        from mind_meter_game_players me join mind_meter_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- mind-meter/supabase/mind_meter.sql
create or replace function public.mind_meter_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bullseyes')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || mind_meter_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from mind_meter_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- tile-tycoon/supabase/tiletycoon.sql
create or replace function public.tiletycoon_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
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
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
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

-- tile-tycoon/supabase/tiletycoon.sql
create or replace function public.tiletycoon_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || tiletycoon_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from tiletycoon_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- two-truths/supabase/two_truths.sql
create or replace function public.two_truths_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', two_truths_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.rounds, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from two_truths_game_players q where q.game_id = g.id) as table
        from two_truths_game_players me join two_truths_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- two-truths/supabase/two_truths.sql
create or replace function public.two_truths_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || two_truths_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from two_truths_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- word-garden/supabase/word_garden.sql
create or replace function public.word_garden_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', word_garden_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.mode, g.layout, me.won, me.score, me.best_word, me.best_pts,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'score', q.score, 'won', q.won) order by q.seat)
             from word_garden_game_players q where q.game_id = g.id) as players
        from word_garden_game_players me join word_garden_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- word-garden/supabase/word_garden.sql
create or replace function public.word_garden_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || word_garden_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from word_garden_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- word-shake/supabase/word_shake.sql
create or replace function public.word_shake_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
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

-- word-shake/supabase/word_shake.sql
create or replace function public.word_shake_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || word_shake_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from word_shake_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- yaniv/supabase/yaniv.sql
create or replace function public.yaniv_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or jg_hidden_from_me(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', yaniv_summary(p),
    -- against each other signed-in person: how often you finished ahead of them
    'opponents', coalesce((
      select jsonb_agg(x order by x.games desc) from (
        select o.player_id as user_id, pl.name,
          count(*) as games,
          count(*) filter (where me.place < o.place) as ahead,
          count(*) filter (where me.place > o.place) as behind
        from yaniv_game_players me
        join yaniv_game_players o on o.game_id = me.game_id and o.seat <> me.seat and o.player_id is not null and o.player_id <> me.player_id
        join pinochle_players pl on pl.id = o.player_id and (not pl.hidden or pl.id = auth.uid())
        where me.player_id = p
        group by o.player_id, pl.name
      ) x), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.mode, g.ended_at, g.players, g.people, me.place, me.score,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'bot', q.is_bot, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from yaniv_game_players q where q.game_id = g.id) as table
        from yaniv_game_players me join yaniv_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('t', g.ended_at, 'w', case when me.place = 1 then 1 else 0 end) order by g.ended_at)
      from yaniv_game_players me join yaniv_games g on g.id = me.game_id where me.player_id = p), '[]'::jsonb)
  ) end;
$$;

-- yaniv/supabase/yaniv.sql
create or replace function public.yaniv_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || yaniv_summary(pl.id) as x
    from pinochle_players pl
    where (not pl.hidden or pl.id = auth.uid()) and (exists (select 1 from yaniv_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- stats/supabase/medals.sql
-- One player's medals: [{ medal, earnedAt, early }]
create or replace function public.jg_medals_of(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('medal', medal, 'earnedAt', earned_at, 'early', early) order by earned_at), '[]'::jsonb)
  from jg_medals where player_id = p and not jg_hidden_from_me(p);
$$;

-- Medal counts for everyone (for the "most medals" trophy).
create or replace function public.jg_medal_counts()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(player_id, n), '{}'::jsonb)
  from (select m.player_id, count(*) as n from jg_medals m join pinochle_players pl on pl.id = m.player_id
        where not pl.hidden or pl.id = auth.uid() group by m.player_id) s;
$$;
