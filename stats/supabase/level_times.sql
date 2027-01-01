-- ⏱️ First-try times in games with levels, and how your median compares with your friends' on the levels you've both done.
-- The page's side is pinochle/js/leveltimes.js. Needs small_saves.sql, treat_tray.sql, dogdoku.sql and friends.sql. Run the whole file. Safe to run again.
-- The rule (the owner's, Jan 1, 2027): only the first try at a level counts, for good. A level not solved on the first try is a miss,
-- which counts as slower than any time. Hints add time, as in challenges. Replays change nothing.
-- A new game with levels: add it to jg_first_times() here and to UNITS in leveltimes.js.

-- secs: seconds (tenths of a second in Bonus Round), 'Infinity' for a miss. Levels with no time on file are left out.
-- Small saves keep the first time as f; a level solved before Jan 1, 2027 has only t, its best time, which stands in for it.
create or replace function public.jg_first_times(p_game text, p_ids uuid[]) returns table (player_id uuid, level int, secs float8)
language sql stable security definer set search_path = '' as $$
  select * from (
    select s.owner, case when e.key ~ '^\d{1,4}$' then e.key::int end as level,
      case when p_game = 'bonus_round' and e.value ->> 's' is distinct from '3' then 'Infinity'::float8
        when e.value ->> 'f' ~ '^[1-9]\d{0,5}$' then (e.value ->> 'f')::float8
        when e.value ->> 't' ~ '^[1-9]\d{0,5}$' then (e.value ->> 't')::float8 end as secs
    from public.jg_small_saves s, lateral jsonb_each(case when jsonb_typeof(s.data -> 'done') = 'object' then s.data -> 'done' else '{}'::jsonb end) e
    where s.game = p_game and p_game in ('bonus_round', 'cryptograms', 'calc_quest') and s.owner = any (p_ids)
    union all
    select t.owner, case when e.key ~ '^\d{1,3}$' then e.key::int end, case when e.value ~ '^[1-9]\d{0,5}$' then e.value::float8 end
    from public.treat_tray_saves t, lateral jsonb_each_text(case when jsonb_typeof(t.times -> 'f') = 'object' then t.times -> 'f' else '{}'::jsonb end) e
    where p_game = 'treat_tray' and t.owner = any (p_ids)
    union all
    -- Sudogku keeps every try: the first one at each level already beaten. 30 seconds for each heart lost or sniff used (DAILY_PENALTY in engine.js).
    select r.player_id, r.level, case when not r.won then 'Infinity'::float8 when r.seconds > 0 then r.seconds + 30.0 * (r.lives_lost + r.hints) end
    from (select distinct on (d.player_id, d.level) d.* from public.dogdoku_results d
      where p_game = 'dogdoku' and d.player_id = any (p_ids) and d.counted order by d.player_id, d.level, d.played_at, d.id) r
    join public.dogdoku_progress p on p.player_id = r.player_id and r.level < p.level
  ) x where x.level is not null and x.secs is not null
$$;

-- { friends: [{ id, name, n: levels both have done, me: my median on those, them: theirs }], mine: { level: seconds or null for a miss } (Sudogku only) }
-- A median is null when half or more of the levels were misses. Friends with fewer than 3 levels in common are left out.
create or replace function public.jg_level_times(p_game text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); ids uuid[]; o jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  select coalesce(array_agg(case when a = me then b else a end), '{}') into ids from public.jg_friends where status = 'friends' and me in (a, b);
  with ft as materialized (select * from public.jg_first_times(p_game, ids || me)),
  both_did as (select f.player_id, m.secs as mine, f.secs as theirs from ft f join ft m on m.player_id = me and m.level = f.level where f.player_id <> me),
  med as (select player_id, count(*) as n,   -- the two middle ones, averaged (the same one twice when the count is odd)
      (percentile_disc(0.5) within group (order by mine) + percentile_disc(0.5) within group (order by mine desc)) / 2 as mine,
      (percentile_disc(0.5) within group (order by theirs) + percentile_disc(0.5) within group (order by theirs desc)) / 2 as theirs
    from both_did group by player_id having count(*) >= 3)
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'n', med.n, 'me', nullif(med.mine, 'Infinity'), 'them', nullif(med.theirs, 'Infinity')) order by med.n desc, pl.name)
      from med join public.pinochle_players pl on pl.id = med.player_id), '[]'::jsonb),
    'mine', case when p_game = 'dogdoku' then coalesce((select jsonb_object_agg(level, nullif(secs, 'Infinity')) from ft where player_id = me), '{}'::jsonb) end) into o;
  return o;
end $$;
revoke all on function public.jg_first_times(text, uuid[]), public.jg_level_times(text) from public, anon, authenticated;
grant execute on function public.jg_level_times(text) to authenticated;
