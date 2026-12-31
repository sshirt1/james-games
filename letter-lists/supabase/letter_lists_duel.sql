-- 📬 Letter Lists challenges for two (letter-lists/duel.js): a 🤝 team game. Both friends get the same letter and the same
-- categories, each plays whenever they like (even at the same time), and every answer you both gave scores a point together.
-- Nobody wins; your points together are the score to beat next time. Needs letter_lists.sql and stats/supabase/async_games.sql,
-- time_limits.sql and guests.sql. Safe to run again.
--
-- A challenge is a row in jg_async_games with game 'letter-lists': state { v: 1, cfg: { rounds, count, time, packs },
-- rs: [{ L: letter, c: [[category id, emoji, name], …] } for each round], c: [rounds each has finished],
-- r: [{ a: [[answers of player 0], [answers of player 1]], m: [1 for each answer you matched, else 0], pts } for each round both
-- have finished], sc: points together }. Until both have finished a round its answers are only in the table below, which no page
-- can read, so neither sees the other's list first.
-- Matching: the page sends each answer with its match keys (keys() in duel.js: the answer and the word the game knows it as, each
-- without spaces, capitals, "the" or a plural ending). Two answers match when they share a key. Answers that don't start with the
-- letter have no keys, so they never match.
-- A finished one also goes in letter_lists_games (id duel-…, team), so it counts for stats, medals and Bricks by itself.
create table if not exists public.letter_lists_duels (
  game_id uuid not null references public.jg_async_games (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  plays jsonb not null default '[]'::jsonb,   -- one for each round started: { s: when (ms), a: [answers], k: [[keys] for each answer], d: true once finished }
  primary key (game_id, player_id)
);
alter table public.letter_lists_duels enable row level security;   -- no policies: only letter_lists_duel() below
revoke all on public.letter_lists_duels from public, anon, authenticated;

-- n answers as the page sent them ([{ a: text, k: [keys] }]), cleaned: texts of 40 letters at most, and only keys that start with the letter
create or replace function public.letter_lists_duel_clean(p jsonb, l text, n int) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'a', coalesce((select jsonb_agg(left(coalesce(case when jsonb_typeof(p -> i) = 'object' then p -> i ->> 'a' end, ''), 40) order by i) from generate_series(0, n - 1) i), '[]'::jsonb),
    'k', coalesce((select jsonb_agg(coalesce((select jsonb_agg(distinct x) from jsonb_array_elements_text(case when jsonb_typeof(p -> i -> 'k') = 'array' then p -> i -> 'k' else '[]'::jsonb end) with ordinality t (x, o)
      where o <= 6 and x ~ ('^' || lower(l) || '[a-z0-9]{0,39}$')), '[]'::jsonb) order by i) from generate_series(0, n - 1) i), '[]'::jsonb))
$$;
-- For each of the n answers: 1 if both players' answers share a key, else 0
create or replace function public.letter_lists_duel_match(a jsonb, b jsonb, n int) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg((exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(a -> i) = 'array' then a -> i else '[]'::jsonb end) x
    where jsonb_typeof(b -> i) = 'array' and (b -> i) ? x))::int order by i), '[]'::jsonb) from generate_series(0, n - 1) i
$$;

-- p_n: the round I'm on (0 is the first). Without p_answers it starts that round, and its clock. p_answers: my list so far
-- ([{ a, k }] for each category). p_done: the round is over. With only p_id it just looks.
-- Gives back { game, mine: my own rounds, now: the server's clock }.
create or replace function public.letter_lists_duel(p_id uuid, p_n int default null, p_answers jsonb default null, p_done boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; mine jsonb; theirs jsonb; pl jsonb; rounds int; n int; st jsonb; r jsonb; m jsonb;
  a0 jsonb; a1 jsonb; myd int; thd int; i int; pts int; got int := 0; shown int := 0; tot int; nm text; gid text; nowms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from public.jg_async_games where id = p_id and game = 'letter-lists' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'rs') is distinct from 'array'
    or jsonb_array_length(g.state -> 'rs') not between 1 and 5 then raise exception 'That challenge isn''t here any more.'; end if;
  k := array_position(g.players, me) - 1; rounds := jsonb_array_length(g.state -> 'rs');
  insert into public.letter_lists_duels (game_id, player_id) values (p_id, me) on conflict do nothing;
  select plays into mine from public.letter_lists_duels where game_id = p_id and player_id = me;
  if p_n is null or g.status <> 'active' then return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine, 'now', nowms); end if;
  if p_n not between 0 and rounds - 1 or (p_answers is not null and (jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 12)) then raise exception 'Bad round.'; end if;
  select count(*) into myd from jsonb_array_elements(mine) x where x ? 'd';
  if p_n = myd then   -- a round that's finished, or one that isn't next, changes nothing
    n := jsonb_array_length(g.state -> 'rs' -> p_n -> 'c');
    if jsonb_array_length(mine) = p_n then mine := mine || jsonb_build_array(jsonb_build_object('s', nowms, 'a', '[]'::jsonb, 'k', '[]'::jsonb)); end if;
    pl := mine -> p_n;
    if p_answers is not null then pl := pl || public.letter_lists_duel_clean(p_answers, g.state -> 'rs' -> p_n ->> 'L', n); end if;
    if p_done then pl := pl || '{"d": true}'::jsonb; end if;
    mine := jsonb_set(mine, array[p_n::text], pl);
    update public.letter_lists_duels set plays = mine where game_id = p_id and player_id = me;
    if p_done then
      myd := p_n + 1;
      st := jsonb_set(jsonb_set(g.state, '{c}', case when jsonb_typeof(g.state -> 'c') = 'array' and jsonb_array_length(g.state -> 'c') = 2 then g.state -> 'c' else '[0, 0]'::jsonb end), array['c', k::text], to_jsonb(myd));
      select plays into theirs from public.letter_lists_duels where game_id = p_id and player_id = g.players[2 - k];
      theirs := coalesce(theirs, '[]'::jsonb);
      select count(*) into thd from jsonb_array_elements(theirs) x where x ? 'd';
      r := case when jsonb_typeof(st -> 'r') = 'array' then st -> 'r' else '[]'::jsonb end;
      -- every round you've both finished is shown to both of you
      for i in jsonb_array_length(r) .. least(myd, thd) - 1 loop
        n := jsonb_array_length(g.state -> 'rs' -> i -> 'c');
        a0 := case when k = 0 then mine -> i else theirs -> i end; a1 := case when k = 0 then theirs -> i else mine -> i end;
        m := public.letter_lists_duel_match(a0 -> 'k', a1 -> 'k', n);
        pts := (select count(*) from jsonb_array_elements(m) x where x = '1'::jsonb);
        r := r || jsonb_build_array(jsonb_build_object('a', jsonb_build_array(coalesce(a0 -> 'a', '[]'::jsonb), coalesce(a1 -> 'a', '[]'::jsonb)), 'm', m, 'pts', pts));
        got := got + pts; shown := shown + 1;
      end loop;
      tot := (select coalesce(sum((x ->> 'pts')::int), 0) from jsonb_array_elements(r) x);
      st := st || jsonb_build_object('r', r, 'sc', tot);
      select name into nm from public.pinochle_players where id = me;
      if myd >= rounds and thd >= rounds then
        update public.jg_async_games set state = st, status = 'done', turn = null, winners = '{}', version = version + 1, updated_at = now(), last_mover = me,
          summary = left('🤝 You matched ' || tot || ' answer' || case when tot = 1 then '' else 's' end || ' together!', 200) where id = p_id returning * into g;
        gid := 'duel-' || p_id;
        begin   -- a stats problem must never stop a challenge from finishing
          insert into public.letter_lists_games (id, mode, team, online, players, cats, seconds, rounds, end_type, end_value, cancel, bonus, started_at, reported_by)
            values (gid, 'match', true, true, 2, jsonb_array_length(st -> 'rs' -> 0 -> 'c'), least(greatest(coalesce((st #>> '{cfg,time}')::int, 120), 10), 3600), rounds, 'rounds', rounds, false, false, g.created_at, me)
            on conflict do nothing;
          for i in 0..1 loop
            insert into public.letter_lists_game_players (game_id, seat, player_id, name, is_bot, score, place, good, unique_answers, bonus, best_round, matches)
              select gid, i, g.players[i + 1], coalesce((select left(p.name, 24) from public.pinochle_players p where p.id = g.players[i + 1]), 'Player'), false, tot, 1,
                (select count(*) from jsonb_array_elements(case when i = k then mine else theirs end) x cross join lateral jsonb_array_elements(coalesce(x -> 'k', '[]'::jsonb)) y where jsonb_array_length(y) > 0),
                tot, 0, (select coalesce(max((x ->> 'pts')::int), 0) from jsonb_array_elements(r) x), tot
            on conflict do nothing;
          end loop;
        exception when others then raise warning 'letter lists challenge stats: %', sqlerrm;
        end;
      else
        update public.jg_async_games set state = st, version = version + 1, updated_at = now(), last_mover = me,
          turn = case when myd >= rounds then g.players[2 - k] when thd >= rounds then me else g.turn end,
          summary = case when shown > 0 then left(coalesce(nm, 'Your friend') || ' finished round ' || myd || ': you matched ' || got || '!', 200)
            when myd >= rounds then left(coalesce(nm, 'Your friend') || ' has played. Your turn on the same letter!', 200) else g.summary end
        where id = p_id returning * into g;
      end if;
    end if;
  end if;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine, 'now', nowms);
end $$;

-- A team game has no winner, also when it ends by ⏰ time running out or ⏹️ someone stopping it
create or replace function public.letter_lists_no_winner() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then new.winners := '{}'; end if;
  if new.status = 'done' and new.state ->> 'late' = 'true' and new.state ->> 'quit' = '-1' then new.summary := '⏰ Time ran out for both of you.'; end if;   -- not "a tie"
  return new;
end $$;
drop trigger if exists letter_lists_no_winner on public.jg_async_games;
create trigger letter_lists_no_winner before update on public.jg_async_games for each row when (new.game = 'letter-lists') execute function public.letter_lists_no_winner();

revoke all on function public.letter_lists_duel(uuid, int, jsonb, boolean), public.letter_lists_duel_clean(jsonb, text, int), public.letter_lists_duel_match(jsonb, jsonb, int), public.letter_lists_no_winner() from public, anon, authenticated;
grant execute on function public.letter_lists_duel(uuid, int, jsonb, boolean) to authenticated;

-- The shared functions, each changed as it is now (rivals.sql, guests.sql and time_limits.sql have it too, for when those run again):
--   jg_rivals()        ⚔️ records leave it out (a team game: nobody wins)
--   jg_async_offer()   🔗 links can carry one
--   jg_async_expire()  ⏰ both play at once, like Daily Five and Word Shake: whoever finished fewer rounds ran out of time
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'jg_rivals';
  if d is not null and position('''letter-lists''' in d) = 0 then
    if d !~ 'g\.game not in \(''draw-guess''' then raise exception 'jg_rivals has changed: leave letter-lists out of it by hand'; end if;
    execute regexp_replace(d, 'g\.game not in \(''draw-guess''', 'g.game not in (''draw-guess'', ''letter-lists''');
  end if;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'jg_async_offer';
  if d is not null and position('''letter-lists''' in d) = 0 then
    if position('''treat-tray''' in d) = 0 then raise exception 'jg_async_offer has changed: add letter-lists to its list by hand'; end if;
    execute replace(d, '''treat-tray''', '''treat-tray'', ''letter-lists''');
  end if;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'jg_async_expire';
  if d is not null and position('''letter-lists''' in d) = 0 then
    if position('g.game in (''daily-five'', ''word-shake'')' in d) = 0 then raise exception 'jg_async_expire has changed: add letter-lists by hand'; end if;
    execute replace(d, 'g.game in (''daily-five'', ''word-shake'')', 'g.game in (''daily-five'', ''word-shake'', ''letter-lists'')');
  end if;
end $$;
