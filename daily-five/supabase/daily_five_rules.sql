-- 🖐️ Daily Five 📏 rules for challenges (Dec 31, 2026): the part of daily_five.sql to run on the live database for them.
-- Adds daily_five_marks(), daily_five_fits() and daily_five_close(), and replaces daily_five_duel() so it plays by state.o.
-- daily_five.sql has the same text (test/database.test.mjs checks), so change it there too. Safe to run again.
-- ---- copied from daily_five.sql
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
