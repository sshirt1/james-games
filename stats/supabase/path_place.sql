-- 🏅 "You're in 3rd place of 12 players": how far along a game's path of levels you are, against everyone who has solved at least one.
-- The page (pinochle/js/place.js) only ever gets numbers: no names and no list. Run the whole file. Safe to run again.
-- A new game with levels: add a line to jg_path_levels() here and run it again, then call placeHTML() in the game.

-- Levels solved by each player in one game. Bonus Round: only the ones solved on the first try (3 stars).
create or replace function public.jg_path_levels(p_game text) returns table (player_id uuid, n int) language sql stable security definer set search_path = '' as $$
  select player_id, level - 1 from public.dogdoku_progress where p_game = 'dogdoku'
  union all select owner, (select count(*)::int from jsonb_object_keys(case when jsonb_typeof(done) = 'object' then done else '{}'::jsonb end)) from public.treat_tray_saves where p_game = 'treat_tray'
  union all select s.owner, (select count(*)::int from jsonb_object_keys(case when jsonb_typeof(d.x) = 'object' then d.x else '{}'::jsonb end) k where k ~ '^\d{1,4}$' and (p_game <> 'bonus_round' or d.x -> k ->> 's' = '3'))
    from public.jg_small_saves s, lateral (select s.data -> case s.game when 'comet_keys' then 'lv' else 'done' end as x) d
    where s.game = p_game and p_game in ('bonus_round', 'cryptograms', 'calc_quest', 'comet_keys')
$$;

-- p_mine: the levels this device knows are solved (the account's copy arrives a few seconds after a win).
-- { n: my levels, place (null until 1 level is solved), players, tied: others with just as many, next: levels to reach the next player ahead,
-- lead: how far in front of the closest player behind, only for someone alone in first place }
create or replace function public.jg_path_place(p_game text, p_mine int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); mine int; r record;
begin
  if me is null then raise exception 'not signed in'; end if;
  select greatest(least(greatest(coalesce(p_mine, 0), 0), 9999), coalesce((select max(n) from public.jg_path_levels(p_game) where player_id = me), 0)) into mine;
  select count(*) as others, count(*) filter (where n > mine) as ahead, count(*) filter (where n = mine) as tied, min(n) filter (where n > mine) - mine as next, mine - max(n) as lead
    into r from public.jg_path_levels(p_game) where player_id <> me and n > 0;
  return jsonb_build_object('n', mine, 'place', case when mine > 0 then r.ahead + 1 end, 'players', r.others + (mine > 0)::int, 'tied', r.tied, 'next', r.next, 'lead', case when r.ahead + r.tied = 0 then r.lead end);
end $$;
revoke all on function public.jg_path_levels(text), public.jg_path_place(text, int) from public, anon, authenticated;
grant execute on function public.jg_path_place(text, int) to authenticated;
