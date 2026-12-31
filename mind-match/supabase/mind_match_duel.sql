-- James Games: 📬 Mind Match challenges, played by two friends taking turns (mind-match/duel.js).
-- A team game, not a race: the two of you try to think alike, and your points together are the score to beat next time.
--
-- A challenge is a row of jg_async_games (stats/supabase/async_games.sql) with game 'mind-match'. Its state:
--   { v: 1, deck: [54 picture ids], pool: [the words that fit them], n: 5 words, pc: 3 pictures each,
--     w: [the words so far], r: [{ p: [[seat 0's picks], [seat 1's picks]], pts }], sc: points together }
-- Seat 0 picks the 1st word, seat 1 the 2nd, and so on. On your turn you first pick the pictures for the word your
-- friend chose (then you both see how you matched), and then choose the next word and pick your pictures for it.
-- The pictures picked for a word nobody has answered yet stay here in mind_match_duels, which no page can read,
-- so they're never in the game's state before the other player has picked too.
-- It never has a winner (winners stay empty), so it isn't in the ⚔️ records (jg_rivals() in rivals.sql leaves it out). Finishing one pays 🧱 Bricks
-- for playing (jg_brick_duel() in bricks.sql), and links (jg_async_offer() in guests.sql) can carry one.
--
-- Needs async_games.sql, time_limits.sql, guests.sql and bricks.sql. Safe to run again.

create table if not exists public.mind_match_duels (
  game_id uuid not null references public.jg_async_games (id) on delete cascade,
  round int not null,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  picks jsonb not null,
  primary key (game_id, round)
);
alter table public.mind_match_duels enable row level security;   -- no policies: only mind_match_duel() below
revoke all on public.mind_match_duels from public, anon, authenticated;

-- 3 different pictures of this game's deck?
create or replace function public.mind_match_picks_ok(p jsonb, s jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) = coalesce((s ->> 'pc')::int, 3)
    and not exists (select 1 from jsonb_array_elements(p) x where jsonb_typeof(x) <> 'string' or not (s -> 'deck') @> jsonb_build_array(x))
    and (select count(distinct x) from jsonb_array_elements_text(p) x) = jsonb_array_length(p)
$$;
-- Points for two players' picks, as pairPoints() in engine.js with the same spot bonus on: 1 for each picture you both
-- picked, and 1 more for each spot that matches from the top (1st, 2nd, …) until the first one that's different.
create or replace function public.mind_match_points(a jsonb, b jsonb) returns int language plpgsql immutable set search_path = '' as $$
declare n int := 0; i int := 0;
begin
  select count(*) into n from jsonb_array_elements(a) x where b @> jsonb_build_array(x);
  while i < jsonb_array_length(a) and a -> i = b -> i loop i := i + 1; end loop;
  return n + i;
end $$;

-- With only p_id: just looks. p_answer: my pictures for the word my friend chose (shows the round to both of us).
-- p_word and p_picks: the next word, and my pictures for it (then it's my friend's turn). Both can come in one call.
-- Gives back { game, mine: my pictures for the word waiting on my friend, or null }.
create or replace function public.mind_match_duel(p_id uuid, p_answer jsonb default null, p_word text default null, p_picks jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; st jsonb; nw int; nr int; total int; theirs jsonb; pts int; nm text; mine jsonb;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from public.jg_async_games where id = p_id and game = 'mind-match' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'deck') is distinct from 'array'
    or jsonb_typeof(g.state -> 'w') is distinct from 'array' or jsonb_typeof(g.state -> 'r') is distinct from 'array' then
    raise exception 'That challenge isn''t here any more.';
  end if;
  k := array_position(g.players, me) - 1;
  if g.status = 'active' and (p_answer is not null or p_word is not null) then
    if g.turn is distinct from me then raise exception 'It isn''t your turn.'; end if;
    select name into nm from public.pinochle_players where id = me;
    st := g.state; total := coalesce((st ->> 'n')::int, 5);
    if p_answer is not null then
      nw := jsonb_array_length(st -> 'w'); nr := jsonb_array_length(st -> 'r');
      if nw <> nr + 1 or (nw - 1) % 2 = k then raise exception 'There’s no word to answer.'; end if;
      if not public.mind_match_picks_ok(p_answer, st) then raise exception 'Pick % different pictures.', coalesce(st ->> 'pc', '3'); end if;
      select picks into theirs from public.mind_match_duels where game_id = p_id and round = nr;
      if theirs is null then raise exception 'That challenge isn''t here any more.'; end if;
      pts := public.mind_match_points(p_answer, theirs);
      st := jsonb_set(st, '{r}', (st -> 'r') || jsonb_build_array(jsonb_build_object('p', case when k = 0 then jsonb_build_array(p_answer, theirs) else jsonb_build_array(theirs, p_answer) end, 'pts', pts)));
      st := st || jsonb_build_object('sc', coalesce((st ->> 'sc')::int, 0) + pts);
      delete from public.mind_match_duels where game_id = p_id and round = nr;
      if nr + 1 >= total then
        update public.jg_async_games set state = st, status = 'done', turn = null, winners = '{}', version = version + 1, updated_at = now(), last_mover = me,
          summary = left('🤝 You matched ' || (st ->> 'sc') || ' points together!', 200)
        where id = p_id returning * into g;
        p_word := null;
      else
        update public.jg_async_games set state = st, version = version + 1, updated_at = now(), last_mover = me,
          summary = left(coalesce(nm, 'Your friend') || ' matched ' || pts || ' for “' || (st -> 'w' ->> nr) || '”.', 200)
        where id = p_id returning * into g;
      end if;
    end if;
    if p_word is not null then
      nw := jsonb_array_length(st -> 'w'); nr := jsonb_array_length(st -> 'r');
      if nw <> nr or nw >= total or nw % 2 <> k then raise exception 'Answer your friend’s word first.'; end if;
      if not (st -> 'pool') @> jsonb_build_array(p_word) or (st -> 'w') @> jsonb_build_array(p_word) then raise exception 'Pick one of the words.'; end if;
      if not public.mind_match_picks_ok(p_picks, st) then raise exception 'Pick % different pictures.', coalesce(st ->> 'pc', '3'); end if;
      insert into public.mind_match_duels (game_id, round, player_id, picks) values (p_id, nw, me, p_picks)
        on conflict (game_id, round) do update set player_id = excluded.player_id, picks = excluded.picks;
      st := jsonb_set(st, '{w}', (st -> 'w') || to_jsonb(p_word));
      update public.jg_async_games set state = st, turn = g.players[2 - k], version = version + 1, updated_at = now(), last_mover = me,
        summary = left(coalesce(nm, 'Your friend') || ' picked pictures for “' || p_word || '”. Can you pick the same ones?', 200)
      where id = p_id returning * into g;
    end if;
  end if;
  select picks into mine from public.mind_match_duels where game_id = p_id and player_id = me;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine);
end $$;

-- A team game has no winner, also when it ends by ⏰ time running out or 🏳️ someone stopping it (no "🏆 You win!")
create or replace function public.mind_match_no_winner() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then new.winners := '{}'; end if;
  return new;
end $$;
drop trigger if exists mind_match_no_winner on public.jg_async_games;
create trigger mind_match_no_winner before update on public.jg_async_games for each row when (new.game = 'mind-match') execute function public.mind_match_no_winner();

revoke all on function public.mind_match_picks_ok(jsonb, jsonb), public.mind_match_points(jsonb, jsonb), public.mind_match_duel(uuid, jsonb, text, jsonb), public.mind_match_no_winner() from public, anon, authenticated;
grant execute on function public.mind_match_duel(uuid, jsonb, text, jsonb) to authenticated;

-- 🧱 Bricks for a finished one, and 🔗 links: add 'mind-match' to the games in jg_brick_duel() and jg_async_offer(),
-- and ⚔️ records: jg_rivals() leaves it out. Each changed as it is now (bricks.sql, guests.sql and rivals.sql have it too, for when those run again).
do $$
declare f text; d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'jg_rivals';
  if d is not null and position('mind-match' in d) = 0 then
    if position('cardinality(g.players) = 2' in d) = 0 then raise exception 'jg_rivals has changed: leave mind-match out of it by hand'; end if;
    execute replace(d, 'cardinality(g.players) = 2', 'cardinality(g.players) = 2 and g.game <> ''mind-match''');
  end if;
  foreach f in array array['jg_brick_duel', 'jg_async_offer'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f;
    if d is not null and position('''mind-match''' in d) = 0 then
      if position('''treat-tray'')' in d) = 0 then raise exception '% has changed: add mind-match to its list by hand', f; end if;
      execute replace(d, '''treat-tray'')', '''treat-tray'', ''mind-match'')');
    end if;
  end loop;
end $$;
