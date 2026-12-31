-- 📬 Secret Agents for two, taking turns (secret-agents/duel.js). Two friends play one board together, each whenever they can.
-- Needs stats/supabase/async_games.sql and time_limits.sql. Safe to run again.
--
-- Set up like the two-player board game (since Dec 31, 2026; older missions keep version 1, below): both players have their
-- own secret map of the same 25 words, with 9 agents and 3 double agents. 3 agents are on both maps, so there are 15 to
-- find together. On your turn you guess the cards your partner's clue was about (their agents, as many as you like while
-- you keep finding them), then give a clue for your own agents. A bystander ends the guessing (and that card is known
-- not to be one of theirs, though it may still be one of yours); a double agent ends the mission. Once one player's agents
-- are all found, the other gives every clue. 11, 9 or 7 clues in all (9 is the board game's). ⚡ When they run out, each
-- player gets one last turn to pick the other's agents with no clue, and any card that isn't one ends the mission.
--
-- A challenge is a row in jg_async_games (game 'secret-agents'), state:
--   { v: 2, cfg: { pack, clues }, words: [25 words], open: [25 × null | { k: 'a' | 'x', by: who guessed, s: whose map }],
--     b: [25 × bits: 1 << s when it's known to be a bystander on seat s's map],
--     h: [{ by: whose clue (whose map), w: word (null on the last chance), n, p: [cards picked], e: '' | 'stop' | 'miss' | 'done' | 'double' | 'all', sd }],
--     ph: 'clue' | 'guess' | 'sd', sd: [seats still to have their last chance], used: clues given, last: { i, k, by, s }, why }
--   why: 'all' | 'double' | 'sd' (a bystander on the last chance) | 'clues'
-- The maps are only in secret_agents_duels, which no page can read: secret_agents_duel() gives each player their own map,
-- and both once the mission is over. Every move goes through it (it checks whose turn it is and works out what a card is).
-- A finished mission pays 🧱 Bricks to both (and the win Bricks too when they found everyone). Records (stats/supabase/rivals.sql)
-- count missions won and lost together; one that was ended early or ran out of time doesn't count.
create table if not exists public.secret_agents_duels (
  game_id uuid primary key references public.jg_async_games (id) on delete cascade,
  maps text[] not null   -- two strings of 25 letters, one for each seat: a = their agent, x = their double agent, n = nobody
);
alter table public.secret_agents_duels enable row level security;   -- no policies: only the function below
revoke all on public.secret_agents_duels from public, anon, authenticated;

-- How many of seat s's agents have been found (version 1)
create or replace function public.secret_agents_found(st jsonb, s int) returns int language sql immutable set search_path = '' as $$
  select count(*)::int from jsonb_array_elements(coalesce(st -> 'open', '[]'::jsonb)) x where x ->> 'k' = 'a' and (x ->> 's')::int = s
$$;

-- 🕰️ Version 1 (until Dec 31, 2026): 8 agents each on different cards, 1 double agent each, 8/10/12 clues, a guess limit of
-- the number + 1. Missions started then still play by it: secret_agents_duel() hands them over.
-- With only p_id: just looks (and makes the maps the first time). p_act: 'clue' (p_w, p_n), 'guess' (p_i) or 'stop'.
-- p_version: the version the move was made from (someone else moved first: 'stale').
-- Gives back { game, map: my map, maps: both (once it's over) }.
create or replace function public.secret_agents_duel_v1(p_id uuid, p_act text default null, p_i int default null, p_w text default null, p_n int default null, p_version int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; o int; m text[]; st jsonb; cur jsonb; kind text; w text;
  used int; lim int; lft int; ends text; done boolean := false; won boolean := false; why text; nm text; summ text; nxt int; p uuid;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from public.jg_async_games where id = p_id and game = 'secret-agents' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'words') is distinct from 'array'
    or jsonb_array_length(g.state -> 'words') <> 25 then raise exception 'That challenge isn''t here any more.'; end if;
  k := array_position(g.players, me) - 1; o := 1 - k;
  -- the maps, made once: 8 agents each, never the same card, and a double agent each on two other cards
  insert into public.secret_agents_duels (game_id, maps)
    select p_id, array[string_agg(case when r < 8 then 'a' when r = 16 then 'x' else 'n' end, '' order by i),
                       string_agg(case when r between 8 and 15 then 'a' when r = 17 then 'x' else 'n' end, '' order by i)]
    from (select i, row_number() over (order by random()) - 1 as r from generate_series(0, 24) i) z
  on conflict (game_id) do nothing;
  select maps into m from public.secret_agents_duels where game_id = p_id;

  if p_act is not null then
    if g.status <> 'active' then raise exception 'This mission is over.'; end if;
    if g.turn is distinct from me then raise exception 'It’s your partner’s turn now.'; end if;
    if p_version is not null and p_version <> g.version then raise exception 'stale: someone moved first'; end if;
    st := g.state;
    if jsonb_typeof(st -> 'open') is distinct from 'array' or jsonb_array_length(st -> 'open') <> 25 then
      st := st || jsonb_build_object('open', (select jsonb_agg(null::jsonb) from generate_series(1, 25)));
    end if;
    if jsonb_typeof(st -> 'h') is distinct from 'array' then st := st || '{"h": []}'::jsonb; end if;
    used := coalesce((st ->> 'used')::int, 0); lim := case when (st #>> '{cfg,clues}')::int in (8, 10, 12) then (st #>> '{cfg,clues}')::int else 10 end;
    select name into nm from public.pinochle_players where id = me;

    if p_act = 'clue' then
      if coalesce(st ->> 'ph', 'clue') <> 'clue' then raise exception 'It’s time to guess, not to give a clue.'; end if;
      if public.secret_agents_found(st, k) >= 8 then raise exception 'All your agents have been found already.'; end if;
      if used >= lim then raise exception 'There are no clues left.'; end if;
      w := upper(btrim(coalesce(p_w, '')));
      if w !~ '^[[:alpha:]''-]{1,24}$' then raise exception 'Just one word, with only letters.'; end if;
      if exists (select 1 from jsonb_array_elements_text(st -> 'words') with ordinality x (v, j) where upper(v) = w and st -> 'open' -> (j::int - 1) = 'null'::jsonb) then
        raise exception '% is on the board, so it can’t be a clue.', w;
      end if;
      if p_n is null or p_n not between 1 and 9 then raise exception 'Pick a number from 1 to 9.'; end if;
      st := st || jsonb_build_object('h', (st -> 'h') || jsonb_build_array(jsonb_build_object('by', k, 'w', w, 'n', p_n, 'p', '[]'::jsonb, 'e', '')),
        'ph', 'guess', 'left', p_n + 1, 'used', used + 1, 'last', null);
      nxt := o; summ := left(coalesce(nm, 'Your partner') || ' sent you a clue: ' || w || ' ' || p_n, 200);

    elsif p_act in ('guess', 'stop') then
      cur := st -> 'h' -> -1;
      if st ->> 'ph' <> 'guess' or cur is null or (cur ->> 'by')::int <> o then raise exception 'Wait for a clue first.'; end if;
      if p_act = 'stop' then
        if jsonb_array_length(cur -> 'p') = 0 then raise exception 'Pick at least one card first.'; end if;
        ends := 'stop';
      else
        if p_i is null or p_i not between 0 and 24 or st -> 'open' -> p_i <> 'null'::jsonb then raise exception 'Pick a card that’s still face down.'; end if;
        if substr(m[k + 1], p_i + 1, 1) <> 'n' then raise exception 'That card is on your own map, so it isn’t one of your partner’s agents.'; end if;
        kind := substr(m[o + 1], p_i + 1, 1);
        st := jsonb_set(st, array['open', p_i::text], jsonb_build_object('k', kind, 'by', k, 's', o));
        cur := jsonb_set(cur, '{p}', (cur -> 'p') || to_jsonb(p_i));
        lft := coalesce((st ->> 'left')::int, 1) - 1;
        if kind = 'x' then ends := 'double'; done := true; why := 'double';
        elsif kind = 'a' then
          if public.secret_agents_found(st, 0) + public.secret_agents_found(st, 1) >= 16 then ends := 'all'; done := true; won := true; why := 'all';
          elsif public.secret_agents_found(st, o) >= 8 then ends := 'done';
          elsif lft <= 0 then ends := 'used';
          end if;
        else ends := 'miss';
        end if;
        st := st || jsonb_build_object('left', greatest(lft, 0), 'last', jsonb_build_object('i', p_i, 'k', kind, 'by', k));
      end if;
      if ends is not null then cur := cur || jsonb_build_object('e', ends); end if;
      st := jsonb_set(st, array['h', (jsonb_array_length(st -> 'h') - 1)::text], cur);
      if ends is null then nxt := k;                                    -- keep guessing
      elsif not done then
        if used >= lim then done := true; why := 'clues';                -- that was the last clue
        else
          st := st || '{"ph": "clue"}'::jsonb;
          nxt := case when public.secret_agents_found(st, k) < 8 then k else o end;   -- my clue next, or theirs again when all of mine are found
          if nxt = o then summ := left(coalesce(nm, 'Your partner') || ' found all their agents. Your turn to give a clue!', 200); end if;
        end if;
      end if;
    else raise exception 'Bad move.';
    end if;

    if done then
      update public.jg_async_games set state = st || jsonb_build_object('why', why), status = 'done', turn = null,
        winners = case when won then g.players else '{}'::uuid[] end, version = version + 1, updated_at = now(), last_mover = me,
        summary = case when won then '🎉 You found all the agents together!' when why = 'double' then '🎭 The double agent got you!' else '⏳ Out of clues!' end
      where id = p_id returning * into g;
      if used >= 2 then
        begin   -- 🧱 a Bricks problem must never stop a mission from finishing
          foreach p in array g.players loop
            perform public.jg_brick_play(p);
            perform public.jg_give_bricks(p, 'game', public.jg_brick_rule('game'), 'sa:' || p_id);
            if won then perform public.jg_give_bricks(p, 'win', public.jg_brick_rule('win'), 'saw:' || p_id); end if;
          end loop;
        exception when others then null;
        end;
      end if;
    else
      update public.jg_async_games set state = st, turn = g.players[nxt + 1], version = version + 1, updated_at = now(), last_mover = me,
        summary = coalesce(summ, summary)
      where id = p_id returning * into g;
    end if;
  end if;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'map', m[k + 1], 'maps', case when g.status <> 'active' then to_jsonb(m) end);
end $$;

-- How many of the agents on map m are still hiding (version 2: a card is found once, whoever's agent it is)
create or replace function public.secret_agents_hiding(m text, st jsonb) returns int language sql immutable set search_path = '' as $$
  select count(*)::int from generate_series(0, 24) i where substr(m, i + 1, 1) = 'a' and coalesce(st -> 'open' -> i, 'null'::jsonb) = 'null'::jsonb
$$;

-- With only p_id: just looks (and makes the maps the first time). p_act: 'clue' (p_w, p_n), 'guess' (p_i) or 'stop'.
-- p_version: the version the move was made from (someone else moved first: 'stale').
-- Gives back { game, map: my map, maps: both (once it's over) }.
create or replace function public.secret_agents_duel(p_id uuid, p_act text default null, p_i int default null, p_w text default null, p_n int default null, p_version int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; o int; m text[]; st jsonb; cur jsonb; kind text; w text; b int;
  used int; lim int; ends text; done boolean := false; won boolean := false; why text; nm text; onm text; summ text; nxt int; p uuid; q jsonb;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if coalesce((select (state ->> 'v')::int from public.jg_async_games where id = p_id and game = 'secret-agents'), 2) < 2 then
    return public.secret_agents_duel_v1(p_id, p_act, p_i, p_w, p_n, p_version);   -- a mission started before Dec 31, 2026
  end if;
  select * into g from public.jg_async_games where id = p_id and game = 'secret-agents' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'words') is distinct from 'array'
    or jsonb_array_length(g.state -> 'words') <> 25 then raise exception 'That challenge isn''t here any more.'; end if;
  k := array_position(g.players, me) - 1; o := 1 - k;
  -- the maps, made once, as in the board game: 9 agents and 3 double agents each. 3 agents are on both maps, and of each
  -- map's double agents, one is a double agent on the other map too, one is the other's agent and one is a bystander there.
  insert into public.secret_agents_duels (game_id, maps)
    select p_id, array[string_agg(case when r <= 8 then 'a' when r in (14, 15, 16) then 'x' else 'n' end, '' order by i),
                       string_agg(case when r <= 2 or r between 9 and 14 then 'a' when r in (8, 15, 17) then 'x' else 'n' end, '' order by i)]
    from (select i, row_number() over (order by random()) - 1 as r from generate_series(0, 24) i) z
  on conflict (game_id) do nothing;
  select maps into m from public.secret_agents_duels where game_id = p_id;

  if p_act is not null then
    if g.status <> 'active' then raise exception 'This mission is over.'; end if;
    if g.turn is distinct from me then raise exception 'It’s your partner’s turn now.'; end if;
    if p_version is not null and p_version <> g.version then raise exception 'stale: someone moved first'; end if;
    st := g.state;
    if jsonb_typeof(st -> 'open') is distinct from 'array' or jsonb_array_length(st -> 'open') <> 25 then
      st := st || jsonb_build_object('open', (select jsonb_agg(null::jsonb) from generate_series(1, 25)));
    end if;
    if jsonb_typeof(st -> 'b') is distinct from 'array' or jsonb_array_length(st -> 'b') <> 25 then
      st := st || jsonb_build_object('b', (select jsonb_agg(0) from generate_series(1, 25)));
    end if;
    if jsonb_typeof(st -> 'h') is distinct from 'array' then st := st || '{"h": []}'::jsonb; end if;
    used := coalesce((st ->> 'used')::int, 0); lim := case when (st #>> '{cfg,clues}')::int in (7, 9, 11) then (st #>> '{cfg,clues}')::int else 9 end;
    select name into nm from public.pinochle_players where id = me;
    select name into onm from public.pinochle_players where id = g.players[o + 1];

    if p_act = 'clue' then
      if coalesce(st ->> 'ph', 'clue') <> 'clue' then raise exception 'It’s time to guess, not to give a clue.'; end if;
      if public.secret_agents_hiding(m[k + 1], st) = 0 then raise exception 'All your agents have been found already.'; end if;
      if used >= lim then raise exception 'There are no clues left.'; end if;
      w := upper(btrim(coalesce(p_w, '')));
      if w !~ '^[[:alpha:]''-]{1,24}$' then raise exception 'Just one word, with only letters.'; end if;
      if exists (select 1 from jsonb_array_elements_text(st -> 'words') with ordinality x (v, j) where upper(v) = w and st -> 'open' -> (j::int - 1) = 'null'::jsonb) then
        raise exception '% is on the board, so it can’t be a clue.', w;
      end if;
      if p_n is null or p_n not between 1 and 9 then raise exception 'Pick a number from 1 to 9.'; end if;
      st := st || jsonb_build_object('h', (st -> 'h') || jsonb_build_array(jsonb_build_object('by', k, 'w', w, 'n', p_n, 'p', '[]'::jsonb, 'e', '')),
        'ph', 'guess', 'used', used + 1, 'last', null);
      nxt := o; summ := left(coalesce(nm, 'Your partner') || ' sent you a clue: ' || w || ' ' || p_n, 200);

    elsif p_act in ('guess', 'stop') then
      cur := st -> 'h' -> -1;
      if st ->> 'ph' not in ('guess', 'sd') or cur is null or (cur ->> 'by')::int <> o then raise exception 'Wait for a clue first.'; end if;
      if p_act = 'stop' then
        if st ->> 'ph' = 'guess' and jsonb_array_length(cur -> 'p') = 0 then raise exception 'Pick at least one card first.'; end if;
        ends := 'stop';
      else
        b := coalesce((st -> 'b' ->> p_i)::int, 0);
        if p_i is null or p_i not between 0 and 24 or st -> 'open' -> p_i <> 'null'::jsonb then raise exception 'Pick a card that’s still face down.'; end if;
        if b & (1 << o) <> 0 then raise exception 'You already know that one is a bystander.'; end if;
        kind := substr(m[o + 1], p_i + 1, 1);
        cur := jsonb_set(cur, '{p}', (cur -> 'p') || to_jsonb(p_i));
        if kind = 'n' then st := jsonb_set(st, array['b', p_i::text], to_jsonb(b | (1 << o)));
        else st := jsonb_set(st, array['open', p_i::text], jsonb_build_object('k', kind, 'by', k, 's', o));
        end if;
        if kind = 'x' then ends := 'double'; done := true; why := 'double';
        elsif kind = 'a' then
          if (select count(*) from jsonb_array_elements(st -> 'open') x where x ->> 'k' = 'a') >= 15 then ends := 'all'; done := true; won := true; why := 'all';
          elsif public.secret_agents_hiding(m[o + 1], st) = 0 then ends := 'done';
          end if;
        elsif st ->> 'ph' = 'sd' then ends := 'miss'; done := true; why := 'sd';   -- ⚡ no mistakes on the last chance
        else ends := 'miss';
        end if;
        st := st || jsonb_build_object('last', jsonb_build_object('i', p_i, 'k', kind, 'by', k, 's', o));
      end if;
      if ends is not null then cur := cur || jsonb_build_object('e', ends); end if;
      st := jsonb_set(st, array['h', (jsonb_array_length(st -> 'h') - 1)::text], cur);
      if ends is null then nxt := k;                                    -- keep guessing (no limit, as long as they're agents)
      elsif not done and st ->> 'ph' = 'sd' then
        -- ⚡ my last chance is over: my partner's, if they still have mine to find
        q := (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(coalesce(st -> 'sd', '[]'::jsonb)) x where (x #>> '{}')::int <> k);
        if jsonb_array_length(q) = 0 then done := true; why := 'clues';
        else
          nxt := (q ->> 0)::int;
          st := st || jsonb_build_object('sd', q, 'h', (st -> 'h') || jsonb_build_array(jsonb_build_object('by', 1 - nxt, 'w', null, 'n', 0, 'p', '[]'::jsonb, 'e', '', 'sd', true)));
          summ := left('⚡ Last chance! ' || coalesce(nm, 'Your partner') || ' is done. Find their last agents with no clue.', 200);
        end if;
      elsif not done then
        if used >= lim then
          -- ⚡ out of clues: the board game's sudden death. Each of us gets one last turn to pick the other's agents with no
          -- clue (my partner first), and any card that isn't one ends the mission.
          q := (select coalesce(jsonb_agg(s), '[]'::jsonb) from unnest(array[o, k]) s where public.secret_agents_hiding(m[2 - s], st) > 0);
          if jsonb_array_length(q) = 0 then done := true; why := 'clues';
          else
            nxt := (q ->> 0)::int;
            st := st || jsonb_build_object('ph', 'sd', 'sd', q, 'h', (st -> 'h') || jsonb_build_array(jsonb_build_object('by', 1 - nxt, 'w', null, 'n', 0, 'p', '[]'::jsonb, 'e', '', 'sd', true)));
            summ := left('⚡ Out of clues! Last chance: find ' || coalesce(nm, 'your partner') || '’s last agents with no clue.', 200);
            if nxt = k then summ := left('⚡ Out of clues! Last chance: find ' || coalesce(onm, 'your partner') || '’s last agents with no clue.', 200); end if;
          end if;
        else
          st := st || '{"ph": "clue"}'::jsonb;
          nxt := case when public.secret_agents_hiding(m[k + 1], st) > 0 then k else o end;   -- my clue next, or theirs again when all of mine are found
          if nxt = o then summ := left(coalesce(nm, 'Your partner') || '’s agents are all found. Your turn to give a clue!', 200); end if;
        end if;
      end if;
    else raise exception 'Bad move.';
    end if;

    if done then
      update public.jg_async_games set state = st || jsonb_build_object('why', why), status = 'done', turn = null,
        winners = case when won then g.players else '{}'::uuid[] end, version = version + 1, updated_at = now(), last_mover = me,
        summary = case when won then '🎉 You found all the agents together!' when why = 'double' then '🎭 The double agent got you!'
                       when why = 'sd' then '😬 A bystander on the last chance!' else '⏳ Out of clues!' end
      where id = p_id returning * into g;
      if used >= 2 then
        begin   -- 🧱 a Bricks problem must never stop a mission from finishing
          foreach p in array g.players loop
            perform public.jg_brick_play(p);
            perform public.jg_give_bricks(p, 'game', public.jg_brick_rule('game'), 'sa:' || p_id);
            if won then perform public.jg_give_bricks(p, 'win', public.jg_brick_rule('win'), 'saw:' || p_id); end if;
          end loop;
        exception when others then null;
        end;
      end if;
    else
      update public.jg_async_games set state = st, turn = g.players[nxt + 1], version = version + 1, updated_at = now(), last_mover = me,
        summary = coalesce(summ, summary)
      where id = p_id returning * into g;
    end if;
  end if;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'map', m[k + 1], 'maps', case when g.status <> 'active' then to_jsonb(m) end);
end $$;

revoke all on function public.secret_agents_duel(uuid, text, int, text, int, int), public.secret_agents_duel_v1(uuid, text, int, text, int, int),
  public.secret_agents_found(jsonb, int), public.secret_agents_hiding(text, jsonb) from public, anon, authenticated;
grant execute on function public.secret_agents_duel(uuid, text, int, text, int, int) to authenticated;
