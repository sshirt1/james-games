-- James Games: 👤 player profiles (profile/index.html).
-- A profile shows what the 🏆 Leaderboard doesn't: favorite games (by how often you play them, solo games too), when
-- you play (a 12-week calendar, day streaks, time of day), recent games and who they were with, a 🏅 showcase of up to
-- three medals the player picks, and (on your own profile) the people you played with recently, to add or invite.
-- No wins, win rates or places: those stay on the Leaderboard and each game's 📊 Stats.
--
-- Who can see a profile: you and your 👥 friends (jg_can_see), like the standings. On a friend's profile the recent
-- games don't say who else was there (that's their business), only whether you were.
--
-- Needs pinochle.sql, friends.sql, friends_only.sql / hide_me_friends.sql (jg_can_see) and medals.sql.
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- ---------------------------------------------------------------- the 🏅 showcase: up to 3 medal ids, in order
alter table public.pinochle_players add column if not exists showcase text[] not null default '{}';

-- Every saved game a player was in: one row per (game, other signed-in player); other is null when nobody else was
-- signed in. game is the table's prefix ('yaniv', 'tiletycoon', 'capture_the_flag'…), plus Dogdoku's Dog Path levels
-- ('dogdoku') and Letter Dash solo games ('letter_dash'). Bingo's big rooms don't list the other players.
-- Finds every *_game_players table by itself, so a new game is included with no change here.
create or replace function public.jg_play_rows(p uuid)
returns table (game text, gid text, ts timestamptz, other uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  t text; pre text; q text := '';
begin
  if p is null then return; end if;
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'player_id' and c.table_name like '%\_game\_players'
      and exists (select 1 from information_schema.columns d where d.table_schema = 'public' and d.table_name = c.table_name and d.column_name = 'game_id')
      and exists (select 1 from information_schema.columns e where e.table_schema = 'public'
                  and e.table_name = left(c.table_name, length(c.table_name) - length('_game_players')) || '_games' and e.column_name = 'ended_at')
  loop
    pre := left(t, length(t) - length('_game_players'));
    q := q || case when q = '' then '' else ' union all ' end
      || case when t = 'bingo_game_players' then
           format('select distinct %L::text, g.id::text, g.ended_at, null::uuid from %I m join %I g on g.id = m.game_id where m.player_id = $1',
                  pre, t, pre || '_games')
         else
           format('select distinct %L::text, g.id::text, g.ended_at, o.player_id from %I m join %I g on g.id = m.game_id
                     left join %I o on o.game_id = m.game_id and o.player_id is not null and o.player_id <> $1
                   where m.player_id = $1', pre, t, pre || '_games', t)
         end;
  end loop;
  if to_regclass('public.dogdoku_results') is not null then
    q := q || case when q = '' then '' else ' union all ' end
      || 'select ''dogdoku''::text, id::text, played_at, null::uuid from dogdoku_results where player_id = $1';
  end if;
  if to_regclass('public.letter_dash_solo') is not null then
    q := q || case when q = '' then '' else ' union all ' end
      || 'select ''letter_dash''::text, id::text, ended_at, null::uuid from letter_dash_solo where player_id = $1';
  end if;
  if q = '' then return; end if;
  return query execute q using p;
end $$;

-- A player's profile, or null if you can't see it (not you and not your friend). p_tz: the viewer's time zone
-- (like 'America/Chicago'), for the calendar days and the time of day.
-- { user: { id, name, avatar, since, me }, friendsSince, pet, total, games: [{ game, n, last }], days: [{ d, n }],
--   hours: [{ h, n }], recent: [{ game, at, with: [ids] (your own profile) | withMe (a friend's) }],
--   people (your own): [{ id, name, avatar, n, last, lastGame, friend: 'friends' | 'asked' | 'incoming' | null }],
--   together (a friend's): { n, last, lastGame }, showcase: [{ medal, earnedAt }], medals }
create or replace function public.jg_profile(p uuid, p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  tz text := 'UTC';
  self boolean;
  res jsonb;
  pet text;
begin
  if me is null or p is null or not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then return null; end if;
  self := (p = me);
  if p_tz is not null and exists (select 1 from pg_timezone_names where name = p_tz) then tz := p_tz; end if;
  if to_regclass('public.pocket_pet_pets') is not null then
    execute 'select name from pocket_pet_pets where owner = $1 and hatched_at is not null' into pet using p;
  end if;

  with pr as materialized (select * from jg_play_rows(p)),
  plays as materialized (select distinct r.game, r.gid, r.ts from pr r),
  mine as materialized (select distinct r.game, r.gid from jg_play_rows(case when self then null else me end) r),
  ppl as (
    select r.other as id, count(distinct (r.game, r.gid)) as n, max(r.ts) as last,
           (array_agg(r.game order by r.ts desc))[1] as last_game
    from pr r where r.other is not null group by r.other
  )
  select jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name, 'avatar', avatar, 'since', created_at, 'me', self) from pinochle_players where id = p),
    'friendsSince', case when self then null else
      (select coalesce(answered_at, created_at) from jg_friends where status = 'friends' and ((a = p and b = me) or (a = me and b = p)) limit 1) end,
    'pet', pet,
    'total', (select count(*) from plays),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', game, 'n', n, 'last', last) order by n desc, last desc)
      from (select game, count(*) as n, max(ts) as last from plays group by game) x), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d)
      from (select (ts at time zone tz)::date as d, count(*) as n from plays group by 1 order by 1 desc limit 800) x), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h)
      from (select extract(hour from ts at time zone tz)::int as h, count(*) as n from plays group by 1) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(case when self
        then jsonb_build_object('game', x.game, 'at', x.ts, 'with',
          coalesce((select jsonb_agg(distinct r.other) from pr r where r.game = x.game and r.gid = x.gid and r.other is not null), '[]'::jsonb))
        else jsonb_build_object('game', x.game, 'at', x.ts, 'withMe', exists (select 1 from mine m where m.game = x.game and m.gid = x.gid))
      end order by x.ts desc)
      from (select * from plays order by ts desc limit 8) x), '[]'::jsonb),
    'people', case when not self then null else coalesce((select jsonb_agg(jsonb_build_object(
        'id', pl.id, 'name', pl.name, 'avatar', pl.avatar, 'n', x.n, 'last', x.last, 'lastGame', x.last_game,
        'friend', (select case when f.status = 'friends' then 'friends' when f.a = me then 'asked' else 'incoming' end
                   from jg_friends f where (f.a = me and f.b = pl.id) or (f.a = pl.id and f.b = me) limit 1))
        order by x.last desc)
      from (select * from ppl order by last desc limit 12) x join pinochle_players pl on pl.id = x.id), '[]'::jsonb) end,
    'together', case when self then null else (
      select jsonb_build_object('n', count(*), 'last', max(pl.ts), 'lastGame', (array_agg(pl.game order by pl.ts desc))[1])
      from plays pl join mine m on m.game = pl.game and m.gid = pl.gid) end,
    'showcase', coalesce((select jsonb_agg(jsonb_build_object('medal', m.medal, 'earnedAt', m.earned_at) order by s.ord)
      from pinochle_players pp cross join lateral unnest(pp.showcase) with ordinality s(medal, ord)
      join jg_medals m on m.player_id = p and m.medal = s.medal where pp.id = p), '[]'::jsonb),
    'medals', (select count(*) from jg_medals where player_id = p)
  ) into res;
  return res;
end $$;

-- Pick the showcase: up to 3 of your own medals, in the order given (others are left out).
create or replace function public.jg_set_showcase(p_medals text[])
returns text[]
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pick text[];
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select coalesce(array_agg(m order by ord), '{}') into pick from (
    select u.m, min(u.ord) as ord from unnest(coalesce(p_medals, '{}')) with ordinality u(m, ord)
    where exists (select 1 from jg_medals where player_id = me and medal = u.m)
    group by u.m order by min(u.ord) limit 3) x;
  update pinochle_players set showcase = pick where id = me;
  return pick;
end $$;

revoke all on function public.jg_play_rows(uuid) from public, anon, authenticated;
revoke all on function public.jg_profile(uuid, text) from public, anon;
revoke all on function public.jg_set_showcase(text[]) from public, anon;
grant execute on function public.jg_profile(uuid, text) to authenticated;
grant execute on function public.jg_set_showcase(text[]) to authenticated;
