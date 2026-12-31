-- Tests supabase/mind_match_duel.sql (📬 take-turns challenges) on a scratch Postgres, never the live one:
--   load stats/supabase/async_games.sql, time_limits.sql and rivals.sql (with small stand-ins for auth.uid(), pinochle_players, jg_friends,
--   jg_brick_duel() and jg_async_offer()), then mind_match_duel.sql, then: psql -v ON_ERROR_STOP=1 -f mind-match/test/database.test.sql
-- Ann (…a) and Ben (…b) play; Cat (…c) isn't in the game. Prints "ok: database".
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set C '''00000000-0000-0000-0000-00000000000c'''
create temp table t (k text primary key, v jsonb);
create or replace function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.ok(c boolean, what text) returns void language plpgsql as $$ begin if c is not true then raise exception 'failed: %', what; end if; end $$;
create or replace function pg_temp.deck() returns jsonb language sql as $$ select jsonb_agg('p' || i) from generate_series(1, 54) i $$;

select set_config('test.uid', :A, false);
insert into t select 'g', jg_async_create('mind-match', '🧠 Mind Match', array[:A, :B]::uuid[], :A::uuid,
  jsonb_build_object('v', 1, 'deck', pg_temp.deck(), 'pool', '["Summer","Winter","Pets","Cozy","Fast","Food"]'::jsonb, 'n', 3, 'pc', 3, 'w', '[]'::jsonb, 'r', '[]'::jsonb, 'sc', 0));
create or replace function pg_temp.g() returns uuid language sql as $$ select (v ->> 'id')::uuid from t where k = 'g' $$;
create or replace function pg_temp.duel(a jsonb default null, w text default null, p jsonb default null) returns jsonb language sql as $$ select mind_match_duel(pg_temp.g(), a, w, p) $$;

-- strangers and nobody can't look; looking changes nothing
select set_config('test.uid', :C, false); select pg_temp.ok(pg_temp.fails('select pg_temp.duel()'), 'stranger');
select set_config('test.uid', '', false); select pg_temp.ok(pg_temp.fails('select pg_temp.duel()'), 'nobody');
select set_config('test.uid', :A, false); select pg_temp.ok((pg_temp.duel() -> 'game' ->> 'version')::int = 1, 'look');
-- Ann goes first: no word to answer yet; only a word from the pool; 3 different pictures from the deck
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel('["p1","p2","p3"]')$$), 'nothing to answer');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Pizza', '["p1","p2","p3"]')$$), 'word not in pool');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Summer', '["p1","p1","p3"]')$$), 'same picture twice');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Summer', '["p1","p2","x9"]')$$), 'not in deck');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Summer', '["p1","p2"]')$$), 'too few');
insert into t select 'd1', pg_temp.duel(null, 'Summer', '["p1","p2","p3"]');
select pg_temp.ok((select v #>> '{game,turn}' from t where k = 'd1') = :B and (select v -> 'mine' from t where k = 'd1') = '["p1","p2","p3"]', 'set word 1');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Winter', '["p1","p2","p3"]')$$), 'not my turn');
-- Ben sees the word but not Ann's pictures, anywhere
select set_config('test.uid', :B, false);
select pg_temp.ok(((pg_temp.duel() #> '{game,state}') - 'deck')::text not like '%"p2"%' and pg_temp.duel() -> 'mine' = 'null'
  and (select bool_and(((x -> 'state') - 'deck')::text not like '%"p2"%') from jsonb_array_elements(jg_async_list('mind-match')) x), 'hidden');
select pg_temp.ok(not has_table_privilege('authenticated', 'mind_match_duels', 'select'), 'table closed');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Winter', '["p1","p2","p3"]')$$), 'answer first');
-- Ben answers: 2 shared (p1, p3) + same spot from the top (p1 1st, then p9 vs p2 differs) = 3
insert into t select 'd2', pg_temp.duel('["p1","p9","p3"]');
select pg_temp.ok((select v #>> '{game,state,r,0,pts}' from t where k = 'd2') = '3' and (select v #>> '{game,state,sc}' from t where k = 'd2') = '3'
  and (select v #> '{game,state,r,0,p}' from t where k = 'd2') = '[["p1","p2","p3"],["p1","p9","p3"]]' and (select v #>> '{game,turn}' from t where k = 'd2') = :B, 'answer 1');
select pg_temp.ok((select count(*) from mind_match_duels) = 0, 'private row gone');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel('["p1","p9","p3"]')$$), 'answer twice');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Summer', '["p1","p2","p3"]')$$), 'word used');
-- answer and the next word in one call works too (Ann's turn 2): Ben sets Winter, Ann answers it and sets Pets
select pg_temp.duel(null, 'Winter', '["p4","p5","p6"]');
select set_config('test.uid', :A, false);
insert into t select 'd3', pg_temp.duel('["p4","p5","p6"]', 'Pets', '["p7","p8","p9"]');
select pg_temp.ok((select v #>> '{game,state,r,1,pts}' from t where k = 'd3') = '6' and (select v #>> '{game,state,sc}' from t where k = 'd3') = '9'
  and (select v #>> '{game,turn}' from t where k = 'd3') = :B and (select v #> '{game,state,w}' from t where k = 'd3') = '["Summer","Winter","Pets"]', 'answer + word');
-- the last word ends it: no winner, no more moves
select set_config('test.uid', :B, false);
insert into t select 'd4', pg_temp.duel('["p10","p11","p12"]');
select pg_temp.ok((select v #>> '{game,status}' from t where k = 'd4') = 'done' and (select v #> '{game,winners}' from t where k = 'd4') = '[]'
  and (select v #>> '{game,state,sc}' from t where k = 'd4') = '9' and (select v #>> '{game,state,r,2,pts}' from t where k = 'd4') = '0', 'done');
select pg_temp.ok(pg_temp.fails($$select pg_temp.duel(null, 'Cozy', '["p1","p2","p3"]')$$) or pg_temp.duel(null, 'Cozy', '["p1","p2","p3"]') #>> '{game,status}' = 'done', 'nothing after the end');
select pg_temp.ok((select count(*) from mind_match_duels) = 0, 'nothing left over');
-- ⏰ time running out, or stopping it, has no winner either
select set_config('test.uid', :A, false);
update t set v = jg_async_create('mind-match', '🧠 Mind Match', array[:A, :B]::uuid[], :A::uuid,
  jsonb_build_object('v', 1, 'deck', pg_temp.deck(), 'pool', '["Summer","Winter"]'::jsonb, 'n', 3, 'pc', 3, 'w', '[]'::jsonb, 'r', '[]'::jsonb, 'sc', 0)) where k = 'g';
select pg_temp.duel(null, 'Summer', '["p1","p2","p3"]');
select set_config('test.uid', :B, false); select pg_temp.duel('["p1","p2","p3"]', 'Winter', '["p1","p2","p3"]');
update jg_async_games set deadline = now() - interval '1 minute' where id = pg_temp.g();
select jg_async_expire();
select pg_temp.ok((select status = 'done' and winners = '{}' and state ? 'late' from jg_async_games where id = pg_temp.g()), 'late: no winner');
update t set v = jg_async_create('mind-match', '🧠 Mind Match', array[:A, :B]::uuid[], :A::uuid,
  jsonb_build_object('v', 1, 'deck', pg_temp.deck(), 'pool', '["Summer"]'::jsonb, 'n', 3, 'pc', 3, 'w', '[]'::jsonb, 'r', '[]'::jsonb, 'sc', 0)) where k = 'g';
select set_config('test.uid', :B, false);
select jg_async_move(pg_temp.g(), 1, '{"quit":1}'::jsonb, null, null, true, array[:A]::uuid[], true);
select pg_temp.ok((select status = 'done' and winners = '{}' from jg_async_games where id = pg_temp.g()), 'stopped: no winner');
-- links and Bricks know the game (run twice: still one 'mind-match' each)
select pg_temp.ok(jg_async_offer('mind-match') = 'ok', 'offer');
select pg_temp.ok((select (length(d) - length(replace(d, '''mind-match''', ''))) / 12 from (select pg_get_functiondef('jg_brick_duel'::regproc) d) x) = 1, 'bricks list');
select pg_temp.ok(not has_function_privilege('anon', 'mind_match_duel(uuid,jsonb,text,jsonb)', 'execute'), 'anon');
-- not in the ⚔️ records (Ann has finished ones)
select set_config('test.uid', :A, false); select pg_temp.ok(jg_rivals() = '[]', 'not in records');
select 'ok: database';
