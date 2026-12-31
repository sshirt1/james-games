-- Tests dogdoku/supabase/dogdoku_daily.sql on an empty Postgres (stand-ins for the site's accounts, friends and Bricks):
--   createdb t && psql -v ON_ERROR_STOP=1 -d t -f dogdoku/test/daily.test.sql   (run from the repo folder)
do $$ begin create role anon; exception when others then null; end $$; do $$ begin create role authenticated; exception when others then null; end $$; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table pinochle_players (id uuid primary key, name text);
create table friends (a uuid, b uuid);
create function jg_can_see(p uuid) returns boolean language sql stable as $$ select p = auth.uid() or exists (select 1 from public.friends where a = auth.uid() and b = p) $$;
create table bricks (who uuid, kind text, n int, why text);
create function jg_brick_play(p uuid) returns void language sql as $$ select null::void $$;
create function jg_brick_rule(k text) returns int language sql as $$ select case k when 'daily' then 15 else 5 end $$;
create function jg_give_bricks(p uuid, k text, n int, why text) returns void language sql as $$ insert into public.bricks values (p, k, n, why) $$;
-- the three challenge lists, as they are live
create function jg_rivals(p_game text default null) returns jsonb language sql as $$ select to_jsonb(p_game in ('daily-five', 'word-shake', 'treat-tray')) $$;
create function jg_async_offer(p_game text) returns text language plpgsql as $$ begin if p_game not in ('word-shake', 'treat-tray', 'draw-guess') then raise exception 'no'; end if; return 'ok'; end $$;
create function jg_brick_duel(g text) returns boolean language plpgsql as $$ begin if g not in ('daily-five', 'treat-tray') or false then return false; end if; return true; end $$;
insert into pinochle_players values ('00000000-0000-0000-0000-00000000000a', 'Ann'), ('00000000-0000-0000-0000-00000000000b', 'Ben'), ('00000000-0000-0000-0000-00000000000c', 'Cy');
insert into friends values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
\i dogdoku/supabase/dogdoku_daily.sql
\i dogdoku/supabase/dogdoku_daily.sql
do $$
declare t int := dogdoku_daily_today(); r jsonb;
begin
  assert t = ((now() at time zone 'utc')::date - date '2026-12-30') + 1;
  assert jg_rivals('dogdoku')::boolean and jg_rivals('treat-tray')::boolean and jg_async_offer('dogdoku') = 'ok' and jg_async_offer('draw-guess') = 'ok' and jg_brick_duel('dogdoku') and not jg_brick_duel('word-garden'), 'challenge lists';
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
  r := dogdoku_daily_save(jsonb_build_object('day', t, 'solved', true, 'secs', 100, 'lost', 1, 'sniffs', 0));
  assert (r -> 'mine' ->> 'score')::int = 130 and (r -> 'mine' ->> 'place')::int = 1, r::text;
  r := dogdoku_daily_save(jsonb_build_object('day', t, 'solved', true, 'secs', 20, 'lost', 0, 'sniffs', 0));   -- a second try changes nothing
  assert (r -> 'mine' ->> 'score')::int = 130, 'first result stays';
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000b', false);
  r := dogdoku_daily_save(jsonb_build_object('day', t, 'solved', true, 'secs', 90, 'lost', 0, 'sniffs', 1));
  assert (r -> 'mine' ->> 'score')::int = 120 and (r -> 'mine' ->> 'place')::int = 1 and (r ->> 'best')::int = 120, r::text;
  assert jsonb_array_length(r -> 'people') = 1, 'Ben has no friends listed: ' || r::text;   -- Ann is Ben's friend only one way here
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000c', false);
  r := dogdoku_daily_save(jsonb_build_object('day', t, 'solved', true, 'secs', 5000, 'lost', 3, 'sniffs', 0));   -- out of hearts: not solved
  assert (r -> 'mine' ->> 'solved')::boolean = false and r -> 'mine' -> 'place' = 'null'::jsonb and (r ->> 'played')::int = 3 and (r ->> 'solved')::int = 2, r::text;
  begin perform dogdoku_daily_save(jsonb_build_object('day', t + 5, 'solved', true, 'secs', 5)); assert false, 'old day taken'; exception when others then if sqlerrm not like 'too late%' then raise; end if; end;
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
  r := dogdoku_daily_day(t);
  assert jsonb_array_length(r -> 'people') = 2 and r -> 'people' -> 0 ->> 'name' = 'Ben' and (r -> 'mine' ->> 'place')::int = 2, r::text;
  perform set_config('test.uid', '', false);
  r := dogdoku_daily_day(t);
  assert r -> 'people' = '[]'::jsonb and r -> 'mine' = 'null'::jsonb and (r ->> 'played')::int = 3, r::text;
  assert (select count(*) from bricks where why = 'dd:' || t) = 3 and (select sum(n) from bricks) = 35, 'bricks';
  assert not has_function_privilege('anon', 'dogdoku_daily_save(jsonb)', 'execute') and has_function_privilege('anon', 'dogdoku_daily_day(int)', 'execute');
  raise notice 'dogdoku_daily.sql: all good';
end $$;
