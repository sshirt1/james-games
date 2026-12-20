-- James Games: 🙈 "Hide me" now only keeps you off the public 🌟 trophies and away from people who aren't your friends.
-- 👥 Friends always see each other's standings and 📊 Stats (names too, never "🙈 Hidden"). jg_can_see no longer looks at
-- "hidden", jg_hidden_from_me(p) is true only for non-friends, and each game's stats lists of opponents use it.
-- The same changes are in pinochle.sql and every game's own SQL file. Run after friends_only.sql. Safe to run again.

-- ================ pinochle/supabase/pinochle.sql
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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
        join pinochle_players pl on pl.id = o.player_id and not jg_hidden_from_me(pl.id)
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

