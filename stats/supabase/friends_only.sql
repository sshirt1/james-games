-- James Games: 👥 friends-only standings, public 🌟 trophies.
-- Each game's leaderboard (the standings on the 🏆 Leaderboard and in each game's 📊 Stats) now shows only you and your
-- friends; other people's 📊 Stats can only be opened by their friends. The Leaderboard's 🌟 trophies stay public: they
-- come from jg_trophies(), which works over every player but only returns each record's holder. Medals now read each
-- game's every-player list (<game>_leaderboard_all, not callable from the site), so they don't depend on friendships.
-- The same changes are in every game's own SQL file. Needs pinochle.sql, friends.sql, hide_me.sql and medals.sql run before.
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- ================ pinochle/supabase/pinochle.sql
create or replace function public.jg_can_see(p uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  ok boolean := false;
begin
  if p is null or me is null then return false; end if;
  if p = me then return true; end if;
  if coalesce((select hidden from pinochle_players where id = p), false) then return false; end if;
  begin
    select exists (select 1 from jg_friends where status = 'friends' and ((a = p and b = me) or (a = me and b = p))) into ok;
  exception when undefined_table then ok := false;   -- friends.sql not run yet
  end;
  return ok;
end $$;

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

create or replace function public.pinochle_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (select jsonb_build_object('id', id, 'name', name) || pinochle_summary(id) as x from pinochle_players) s;
$$;

create or replace function public.pinochle_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(pinochle_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.jg_can_see(uuid) from public, anon;
grant execute on function public.jg_can_see(uuid) to authenticated;
revoke all on function public.pinochle_leaderboard_all() from public, anon, authenticated;
revoke all on function public.pinochle_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ bingo/supabase/bingo.sql
create or replace function public.bingo_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.bingo_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bingos')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || bingo_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from bingo_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.bingo_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(bingo_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.bingo_leaderboard_all() from public, anon, authenticated;

-- ================ capture-the-flag/supabase/capture_the_flag.sql
create or replace function public.capture_the_flag_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.capture_the_flag_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || capture_the_flag_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from capture_the_flag_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.capture_the_flag_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(capture_the_flag_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.capture_the_flag_leaderboard_all() from public, anon, authenticated;
revoke all on function public.capture_the_flag_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ casino/supabase/casino.sql
create or replace function public.casino_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.casino_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || casino_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from casino_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.casino_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(casino_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.casino_leaderboard_all() from public, anon, authenticated;
revoke all on function public.casino_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ chinese-patience/supabase/chinese_patience.sql
create or replace function public.chinese_patience_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.chinese_patience_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || chinese_patience_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from chinese_patience_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.chinese_patience_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(chinese_patience_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.chinese_patience_leaderboard_all() from public, anon, authenticated;
revoke all on function public.chinese_patience_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ dogdoku/supabase/dogdoku.sql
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

create or replace function public.dogdoku_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(dogdoku_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.dogdoku_leaderboard_all() from public, anon, authenticated;
revoke all on function public.dogdoku_progress_json(uuid) from public, anon, authenticated;  -- only used inside the database

-- ================ doodle-telephone/supabase/doodle_telephone.sql
create or replace function public.doodle_telephone_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.doodle_telephone_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'favs')::int desc, (x ->> 'games')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || doodle_telephone_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from doodle_telephone_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.doodle_telephone_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(doodle_telephone_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.doodle_telephone_leaderboard_all() from public, anon, authenticated;

-- ================ draw-guess/supabase/draw_guess.sql
create or replace function public.draw_guess_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.draw_guess_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || draw_guess_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from draw_guess_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.draw_guess_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(draw_guess_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.draw_guess_leaderboard_all() from public, anon, authenticated;

-- ================ family-game/supabase/family_game.sql
create or replace function public.family_game_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.family_game_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || family_game_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from family_game_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.family_game_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(family_game_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.family_game_leaderboard_all() from public, anon, authenticated;
revoke all on function public.family_game_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ franchise-frenzy/supabase/franchise_frenzy.sql
create or replace function public.franchise_frenzy_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'level')::int desc, (x ->> 'athletes')::int desc, x ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name,
      'games', s.level - 1, 'wins', s.level - 1, 'level', s.level, 'trophies', s.trophies,
      'athletes', s.athletes, 'events', s.events, 'eventPrizes', s.event_prizes,
      'franchise', s.franchise, 'updatedAt', s.updated_at) as x
    from franchise_frenzy_saves s join pinochle_players pl on pl.id = s.player_id
  ) t;
$$;

create or replace function public.franchise_frenzy_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(franchise_frenzy_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.franchise_frenzy_leaderboard_all() from public, anon, authenticated;

-- ================ gem-hunt/supabase/gem_hunt.sql
create or replace function public.gem_hunt_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.gem_hunt_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestScore')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || gem_hunt_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from gem_hunt_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.gem_hunt_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(gem_hunt_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.gem_hunt_leaderboard_all() from public, anon, authenticated;
revoke all on function public.gem_hunt_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ germ-patrol/supabase/germ_patrol.sql
create or replace function public.germ_patrol_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.germ_patrol_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || germ_patrol_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from germ_patrol_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.germ_patrol_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(germ_patrol_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.germ_patrol_leaderboard_all() from public, anon, authenticated;
revoke all on function public.germ_patrol_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ island-builders/supabase/island_builders.sql
create or replace function public.island_builders_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.island_builders_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || island_builders_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from island_builders_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.island_builders_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(island_builders_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.island_builders_leaderboard_all() from public, anon, authenticated;
revoke all on function public.island_builders_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ letter-dash/supabase/letter_dash.sql
create or replace function public.letter_dash_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.letter_dash_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bestSolo')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || letter_dash_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from letter_dash_game_players gp where gp.player_id = pl.id)
       or exists (select 1 from letter_dash_solo s where s.player_id = pl.id))
  ) s;
$$;

create or replace function public.letter_dash_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(letter_dash_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.letter_dash_leaderboard_all() from public, anon, authenticated;
revoke all on function public.letter_dash_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ letter-lists/supabase/letter_lists.sql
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

create or replace function public.letter_lists_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(letter_lists_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.letter_lists_leaderboard_all() from public, anon, authenticated;
revoke all on function public.letter_lists_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ mind-match/supabase/mind_match.sql
create or replace function public.mind_match_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.mind_match_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || mind_match_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from mind_match_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.mind_match_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(mind_match_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.mind_match_leaderboard_all() from public, anon, authenticated;
revoke all on function public.mind_match_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ mind-meter/supabase/mind_meter.sql
create or replace function public.mind_meter_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.mind_meter_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, (x ->> 'bullseyes')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || mind_meter_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from mind_meter_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.mind_meter_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(mind_meter_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.mind_meter_leaderboard_all() from public, anon, authenticated;
revoke all on function public.mind_meter_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ tile-tycoon/supabase/tiletycoon.sql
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

create or replace function public.tiletycoon_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(tiletycoon_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.tiletycoon_leaderboard_all() from public, anon, authenticated;
revoke all on function public.tiletycoon_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ two-truths/supabase/two_truths.sql
create or replace function public.two_truths_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.two_truths_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || two_truths_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from two_truths_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.two_truths_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(two_truths_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.two_truths_leaderboard_all() from public, anon, authenticated;
revoke all on function public.two_truths_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ word-garden/supabase/word_garden.sql
create or replace function public.word_garden_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.word_garden_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || word_garden_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from word_garden_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.word_garden_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(word_garden_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.word_garden_leaderboard_all() from public, anon, authenticated;
revoke all on function public.word_garden_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ word-shake/supabase/word_shake.sql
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

create or replace function public.word_shake_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(word_shake_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.word_shake_leaderboard_all() from public, anon, authenticated;
revoke all on function public.word_shake_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ yaniv/supabase/yaniv.sql
create or replace function public.yaniv_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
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

create or replace function public.yaniv_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || yaniv_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from yaniv_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

create or replace function public.yaniv_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(yaniv_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.yaniv_leaderboard_all() from public, anon, authenticated;
revoke all on function public.yaniv_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions

-- ================ stats/supabase/medals.sql
create or replace function public.jg_award_medals(p uuid, p_game text default null, p_early boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare
  d record;
  cur text := null;
  r jsonb;
  v numeric;
  n int := 0;
begin
  if p is null then return 0; end if;
  for d in select * from jg_medal_defs where p_game is null or game = p_game order by fn loop
    if cur is distinct from d.fn then
      cur := d.fn; r := null;
      begin
        -- the game's every-player list (<fn>_all), so medals don't depend on who saved the game or who's friends
        execute format('select x from jsonb_array_elements(public.%I()) x where x ->> ''id'' = $1 limit 1', d.fn || '_all') into r using p::text;
      exception when others then
        begin
          execute format('select x from jsonb_array_elements(public.%I()) x where x ->> ''id'' = $1 limit 1', d.fn) into r using p::text;
        exception when others then r := null; -- that game's SQL isn't set up yet
        end;
      end;
    end if;
    if r is null or jsonb_typeof(r -> d.field) <> 'number' then continue; end if;
    v := (r ->> d.field)::numeric;
    if v >= d.min then
      insert into jg_medals (player_id, medal, early) values (p, d.id, p_early) on conflict do nothing;
      if found then n := n + 1; end if;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.jg_medal_counts()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(player_id, n), '{}'::jsonb)
  from (select m.player_id, count(*) as n from jg_medals m where jg_can_see(m.player_id) group by m.player_id) s;
$$;

create or replace function public.jg_trophies()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f record;
  rows jsonb;
  outj jsonb := '{}'::jsonb;
  everyone jsonb := '[]'::jsonb;
  me uuid := auth.uid();
begin
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like '%\_leaderboard\_all' and p.pronargs = 0 order by 1 loop
    begin
      execute format('select public.%I()', f.proname) into rows;
    exception when others then continue;
    end;
    select coalesce(jsonb_agg(x), '[]'::jsonb) into rows from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) x
      join pinochle_players pl on pl.id = (x ->> 'id')::uuid where not pl.hidden or pl.id = me;
    everyone := everyone || rows;
    outj := outj || jsonb_build_object(left(f.proname, -4), coalesce((
      select jsonb_object_agg(m.k, jsonb_build_object('best', m.best, 'who',
        (select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'name', x ->> 'name')) from jsonb_array_elements(rows) x
          where jsonb_typeof(x -> m.k) = 'number' and (x ->> m.k)::numeric = m.best)))
      from (select k, max((x ->> k)::numeric) as best from jsonb_array_elements(rows) x, jsonb_object_keys(x) k
            where jsonb_typeof(x -> k) = 'number' group by k) m
      where m.best > 0), '{}'::jsonb));
  end loop;
  -- across all games: most games, most wins, best win rate (5+ games), most medals
  outj := outj || jsonb_build_object('all', (
    with per as (
      select x ->> 'id' as id, max(x ->> 'name') as name,
        sum(coalesce((x ->> 'games')::numeric, 0)) as games, sum(coalesce((x ->> 'wins')::numeric, 0)) as wins
      from jsonb_array_elements(everyone) x where jsonb_typeof(x -> 'games') = 'number' group by 1),
    vals as (
      select id, name, 'games' as k, games as v from per
      union all select id, name, 'wins', wins from per
      union all select id, name, 'pct', round(100.0 * wins / games) from per where games >= 5
      union all select m.player_id::text, pl.name, 'medals', count(*) from jg_medals m join pinochle_players pl on pl.id = m.player_id
        where not pl.hidden or pl.id = me group by m.player_id, pl.name),
    best as (select k, max(v) as b from vals group by k)
    select coalesce(jsonb_object_agg(best.k, jsonb_build_object('best', best.b, 'who',
      (select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name)) from vals v where v.k = best.k and v.v = best.b))), '{}'::jsonb)
    from best where best.b > 0));
  return outj;
end $$;
grant execute on function public.jg_trophies() to anon, authenticated;
