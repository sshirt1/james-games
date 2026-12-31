-- 🕹️ Pinball: its Leaderboard and medals, worked out from the `pinball` small save (stats/supabase/small_saves.sql).
-- Needs the accounts (pinochle.sql), jg_can_see, small_saves.sql (with 'pinball' in jg_small_save's list) and medals.sql.
-- Safe to run again. The medals are also listed in stats/supabase/medals.sql: keep both the same.
--
-- The save: { best: { <theme id>: score }, games, good, missions, top: [[score, theme, when], …] }.
-- A game is a finished game; a win is a game with 3 missions or more (`good`); `best` is the best score in any theme.
-- Scores come from the player's own device, like every small save, so they are capped at a believable size.

-- Every player. Not callable from the site: medals, trophies and groups read it.
create or replace function public.pinball_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (
    select s.owner as id,
      least(greatest(coalesce((select max(v.value::numeric) from jsonb_each_text(case when jsonb_typeof(s.data -> 'best') = 'object' then s.data -> 'best' else '{}'::jsonb end) v
        where v.value ~ '^\d{1,9}$'), 0), 0), 50000000)::bigint as best,
      case when s.data ->> 'games' ~ '^\d{1,6}$' then (s.data ->> 'games')::int else 0 end as games,
      case when s.data ->> 'good' ~ '^\d{1,6}$' then (s.data ->> 'good')::int else 0 end as good,
      case when s.data ->> 'missions' ~ '^\d{1,7}$' then (s.data ->> 'missions')::int else 0 end as missions
    from jg_small_saves s where s.game = 'pinball')
  select coalesce(jsonb_agg(x order by (x ->> 'best')::bigint desc, x ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name, 'games', s.games, 'wins', least(s.good, s.games),
      'best', s.best, 'missions', s.missions) as x
    from s join pinochle_players pl on pl.id = s.id
    where s.games > 0
  ) t;
$$;
-- The standings people see: only you and your 👥 friends.
create or replace function public.pinball_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(pinball_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.pinball_leaderboard_all() from public, anon, authenticated;
grant execute on function public.pinball_leaderboard() to anon, authenticated;

-- Medals as soon as a finished game is saved. (A medal problem never stops a save.)
create or replace function public.pinball_medals() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'UPDATE' and new.data -> 'games' is not distinct from old.data -> 'games' then return null; end if;
    perform jg_award_medals(new.owner, 'pinball');
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function public.pinball_medals() from public, anon, authenticated;
drop trigger if exists pinball_medals on public.jg_small_saves;
create trigger pinball_medals after insert or update on public.jg_small_saves for each row when (new.game = 'pinball') execute function public.pinball_medals();

-- The medals (the same rows are in stats/supabase/medals.sql).
insert into public.jg_medal_defs (id, game, fn, field, min, name, ico, need, tier, sort)
select 'pinball.' || field || '.' || min, 'pinball', 'pinball_leaderboard', field, min, name, ico, need, tier, sort from (values
  ('games', 1, 'First Flip', '🕹️', 'Play a game of Pinball', 1, 1),
  ('games', 10, 'Flipper Fan', '👆', 'Play 10 games of Pinball', 1, 2),
  ('games', 50, 'Arcade Regular', '🎟️', 'Play 50 games of Pinball', 2, 3),
  ('games', 100, 'Pinball Hall of Fame', '🏛️', 'Play 100 games of Pinball', 3, 4),
  ('best', 25000, 'Bumper Buddy', '💥', 'Score 25,000 in one game of Pinball', 1, 10),
  ('best', 100000, 'High Scorer', '🌟', 'Score 100,000 in one game of Pinball', 2, 11),
  ('best', 500000, 'Score Machine', '🚀', 'Score 500,000 in one game of Pinball', 3, 12),
  ('best', 2000000, 'Flipper Wizard', '🧙', 'Score 2,000,000 in one game of Pinball', 4, 13),
  ('missions', 10, 'Mission Ready', '🎯', 'Finish 10 Pinball missions', 1, 20),
  ('missions', 50, 'Mission Hero', '🎖️', 'Finish 50 Pinball missions', 2, 21),
  ('missions', 200, 'Mission Legend', '🏆', 'Finish 200 Pinball missions', 4, 22)
) as d (field, min, name, ico, need, tier, sort)
on conflict (id) do update set game = excluded.game, fn = excluded.fn, field = excluded.field, min = excluded.min,
  name = excluded.name, ico = excluded.ico, need = excluded.need, tier = excluded.tier, sort = excluded.sort;
