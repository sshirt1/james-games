-- James Games: ⏰ time limits for take-your-time games and challenges (everything in jg_async_games: Word Garden and the
-- 📬 challenges of Bonus Round, Cryptograms, Calc Quest, Daily Five and Word Shake). Nothing hangs open forever.
--
-- Whoever starts a game picks how long each move may take: 1 day, 3 days (the default) or 1 week (limit_hours 24, 72, 168).
-- The clock starts again with every move. When it runs out:
--   * a game that was never accepted (someone in it never made a single move) disappears, and counts for nobody;
--   * otherwise the player who stopped moving loses by time-out ("⏰ ran out of time"), like ending a challenge early:
--     it counts in the head-to-head records (stats/supabase/rivals.sql), but pays no 🧱 Bricks (state has 'quit').
--     Turn games: the player whose move it was. Daily Five and Word Shake (both play at once): whoever finished fewer
--     words or rounds (a tie when even). Word Garden with 3 or more players: the late player is out and the game goes on.
-- A 🔔 reminder goes to whoever still has to move a day before time runs out (6 hours before, for a 1-day limit).
--
-- Order: after async_games.sql (and word_garden.sql, rivals.sql). Then stats/supabase/time_limits_cron.sql.
-- Safe to run again.

alter table public.jg_async_games add column if not exists limit_hours int not null default 72;
alter table public.jg_async_games add column if not exists deadline timestamptz;          -- when the clock runs out (active games)
alter table public.jg_async_games add column if not exists moved uuid[] not null default '{}';   -- players who have made a move (the starter counts)
alter table public.jg_async_games add column if not exists reminded int not null default 0;     -- the version the "time is almost up" 🔔 went out for
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'jg_async_games_limit_hours') then
    alter table public.jg_async_games add constraint jg_async_games_limit_hours check (limit_hours in (24, 72, 168));
  end if;
end $$;
create index if not exists jg_async_games_deadline on public.jg_async_games (deadline) where status = 'active';

-- Games already being played when this went live: treated as accepted, with 3 days from now.
update public.jg_async_games set moved = players, deadline = greatest(updated_at, now()) + interval '3 days'
where status = 'active' and deadline is null;

-- The clock: set when a game starts, started again by every move (every function that moves bumps version), and gone when it's over.
create or replace function public.jg_async_clock()
returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.moved := array[new.created_by];
    new.deadline := case when new.status = 'active' then now() + make_interval(hours => new.limit_hours) end;
    return new;
  end if;
  if new.status <> 'active' then new.deadline := null; return new; end if;
  if new.version > old.version then
    new.deadline := now() + make_interval(hours => new.limit_hours);
    if me is not null and me = any (new.players) and not (me = any (new.moved)) then new.moved := array_append(new.moved, me); end if;
  end if;
  return new;
end $$;
drop trigger if exists jg_async_clock on public.jg_async_games;
create trigger jg_async_clock before insert or update on public.jg_async_games for each row execute function public.jg_async_clock();

-- A game as the site reads it: now with its limit, when time runs out, and whether everyone has made a move.
create or replace function public.jg_async_json(g public.jg_async_games, with_state boolean)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'game', g.game, 'label', g.label, 'turn', g.turn, 'status', g.status, 'version', g.version,
    'summary', g.summary, 'winners', to_jsonb(g.winners), 'lastMover', g.last_mover,
    'createdBy', g.created_by, 'createdAt', g.created_at, 'updatedAt', g.updated_at,
    'limitHours', g.limit_hours, 'deadline', g.deadline, 'accepted', g.players <@ g.moved,
    'players', (select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(p.name, '?')) order by u.k)
                from unnest(g.players) with ordinality as u (id, k) left join pinochle_players p on p.id = u.id)
  ) || case when with_state then jsonb_build_object('state', g.state) when g.state ? 'match' then jsonb_build_object('match', (g.state -> 'match') || jsonb_build_object('end', g.state -> 'ended')) else '{}'::jsonb end;
$$;
revoke all on function public.jg_async_json(public.jg_async_games, boolean) from public, anon, authenticated;

-- Starting a game, now with p_limit (24, 72 or 168 hours; anything else is 72). Replaces the one in async_games.sql.
drop function if exists public.jg_async_create(text, text, uuid[], uuid, jsonb, text);
create or replace function public.jg_async_create(p_game text, p_label text, p_players uuid[], p_turn uuid, p_state jsonb, p_summary text default null, p_limit int default 72)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jg_async_games;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if p_players is null or cardinality(p_players) < 2 or cardinality(p_players) > 8 then raise exception 'A game needs 2 to 8 players.'; end if;
  if (select count(distinct x) from unnest(p_players) x) <> cardinality(p_players) then raise exception 'A player is in the game twice.'; end if;
  if not (me = any (p_players)) then raise exception 'You must be in the game.'; end if;
  if (select count(*) from pinochle_players where id = any (p_players)) <> cardinality(p_players) then raise exception 'A player wasn''t found.'; end if;
  if p_turn is null or not (p_turn = any (p_players)) then raise exception 'Pick who goes first.'; end if;
  if pg_column_size(p_state) > 300000 then raise exception 'The game is too big to save.'; end if;
  if (select count(*) from jg_async_games where created_by = me and created_at > now() - interval '1 day') >= 100 then
    raise exception 'That''s a lot of new games today! Try again tomorrow.';
  end if;
  insert into jg_async_games (game, label, players, turn, state, summary, created_by, last_mover, limit_hours)
  values (p_game, left(coalesce(p_label, ''), 40), p_players, p_turn, p_state, left(p_summary, 200), me, me,
          case when p_limit in (24, 72, 168) then p_limit else 72 end)
  returning * into g;
  return jg_async_json(g, true);
end $$;
revoke all on function public.jg_async_create(text, text, uuid[], uuid, jsonb, text, int) from public, anon;
grant execute on function public.jg_async_create(text, text, uuid[], uuid, jsonb, text, int) to authenticated;

-- Each player's word counts in a Word Garden game, worked out from its moves like gameStats() in word-garden/engine.js.
create or replace function public.jg_async_wg_stats(s jsonb)
returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'plays', (select count(*) from jsonb_array_elements(s -> 'moves') m where (m ->> 'p')::int = k and m ->> 'kind' = 'play'),
    'words', (select coalesce(sum(jsonb_array_length(coalesce(m -> 'words', '[]'::jsonb))), 0) from jsonb_array_elements(s -> 'moves') m where (m ->> 'p')::int = k and m ->> 'kind' = 'play'),
    'bingos', (select count(*) from jsonb_array_elements(s -> 'moves') m where (m ->> 'p')::int = k and m ->> 'kind' = 'play' and (m ->> 'bingo')::boolean is true),
    'best', (select jsonb_build_object('w', m -> 'words' ->> 0, 'pts', (m ->> 'pts')::int) from jsonb_array_elements(s -> 'moves') m
             where (m ->> 'p')::int = k and m ->> 'kind' = 'play' order by (m ->> 'pts')::int desc limit 1)
  ) order by k), '[]'::jsonb)
  from generate_series(0, jsonb_array_length(s -> 'players') - 1) k;
$$;

-- ⏰ Ends every game whose time has run out (pg_cron runs it, time_limits_cron.sql). Returns how many it changed.
create or replace function public.jg_async_expire()
returns int
language plpgsql security definer set search_path = public as $$
declare
  g jg_async_games; n int := 0; late int; c0 int; c1 int; s jsonb; live int[]; nxt int; nm text; won uuid[]; ms bigint;
begin
  for g in select * from jg_async_games where status = 'active' and deadline <= now() order by deadline limit 200 for update skip locked loop
    n := n + 1;
    -- never accepted: gone, and counts for nobody
    if g.state ? 'match' and coalesce(g.state #>> '{match,n}', '0') <> '0' and exists (select 1 from jg_async_games p where p.id <> g.id and p.state #>> '{match,id}' = g.state #>> '{match,id}' and p.players @> g.players and g.players @> p.players) then
      -- 🔁 the next round of a match (matches.sql): nobody has played it yet, so it just goes and the match goes quiet
      if g.version <= 1 then delete from jg_async_games where id = g.id; continue; end if;
    elsif not (g.players <@ g.moved) then delete from jg_async_games where id = g.id; continue; end if;
    late := coalesce(array_position(g.players, g.turn), 0) - 1;   -- 0-based seat, -1 when nobody's move
    ms := floor(extract(epoch from now()) * 1000);
    if g.game = 'word-garden' and jsonb_typeof(g.state -> 'out') = 'array' and late >= 0 then
      s := jsonb_set(g.state, array['out', late::text], 'true');
      s := jsonb_set(s, '{moves}', coalesce(s -> 'moves', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('p', late, 'kind', 'out', 'pts', 0, 'at', ms, 'late', true)));
      select array_agg(k - 1 order by k) into live from jsonb_array_elements(s -> 'out') with ordinality o (v, k) where v = 'false'::jsonb;
      select name into nm from pinochle_players where id = g.turn;
      if coalesce(cardinality(live), 0) >= 2 then
        -- 3 or more players: the late one is out and the game goes on with the next player
        select x into nxt from (select unnest(live) x) z order by (x - late + cardinality(g.players)) % cardinality(g.players) limit 1;
        update jg_async_games set state = s || jsonb_build_object('turn', nxt), turn = players[nxt + 1], version = version + 1, updated_at = now(),
          summary = left(coalesce(nm, 'A player') || ' ran out of time and is out.', 200)
        where id = g.id;
        continue;
      end if;
      s := s || jsonb_build_object('late', true, 'turn', coalesce(live[1], late), 'stats', jg_async_wg_stats(s),
        'over', jsonb_build_object('reason', 'time', 'adj', (select jsonb_agg(0) from jsonb_array_elements(s -> 'players')), 'winners', to_jsonb(coalesce(live, '{}')), 'at', ms));
      won := (select array_agg(g.players[x + 1]) from unnest(live) x);
    elsif g.game in ('daily-five', 'word-shake', 'letter-lists') and cardinality(g.players) = 2 then
      -- both play at once: whoever finished fewer words or rounds ran out of time (a tie when they're even)
      c0 := coalesce((g.state #>> '{c,0}')::int, 0); c1 := coalesce((g.state #>> '{c,1}')::int, 0);
      late := case when c0 < c1 then 0 when c1 < c0 then 1 else -1 end;
      won := case when late < 0 then g.players else array[g.players[2 - late]] end;
      s := g.state || jsonb_build_object('quit', late, 'late', true);
      nm := case when late >= 0 then (select name from pinochle_players where id = g.players[late + 1]) end;
    elsif g.game = 'secret-agents' then
      -- 🕵️ played together: nobody wins, and it doesn't count in the records (rivals.sql skips it, since it has 'quit')
      won := '{}'; s := g.state || jsonb_build_object('quit', late, 'late', true);
      select name into nm from pinochle_players where id = g.turn;
    else
      won := (select array_agg(x) from unnest(g.players) x where x is distinct from g.turn);
      if late < 0 then won := g.players; end if;
      s := g.state || jsonb_build_object('quit', late, 'late', true);
      select name into nm from pinochle_players where id = g.turn;
    end if;
    update jg_async_games set state = s, status = 'done', turn = null, winners = won, version = version + 1, updated_at = now(),
      summary = left(case when late >= 0 then '⏰ ' || coalesce(nm, 'A player') || ' ran out of time.' else '⏰ Time ran out. It’s a tie!' end, 200)
    where id = g.id;
  end loop;
  return n;
end $$;

-- 🔔 What jg-push should send now (action 'async_due', called by time_limits_cron.sql). Each one is claimed once.
--   { kind: 'soon', id, game, label, to: [who still has to move], deadline }   time is almost up
--   { kind: 'late', id, game, label, to: [everyone], winners, summary }        a game just ended by time-out
create or replace function public.jg_async_due()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb := '[]'::jsonb; g jg_async_games;
begin
  perform jg_async_expire();
  for g in update jg_async_games set pushed = version
           where status = 'done' and pushed < version and state ? 'late' and updated_at > now() - interval '1 day'
           returning * loop
    out := out || jsonb_build_array(jsonb_build_object('kind', 'late', 'id', g.id, 'game', g.game, 'label', g.label,
      'to', to_jsonb(g.players), 'winners', to_jsonb(coalesce(g.winners, '{}')), 'summary', g.summary));
  end loop;
  for g in update jg_async_games set reminded = version
           where status = 'active' and reminded < version and deadline > now()
             and deadline <= now() + case when limit_hours <= 24 then interval '6 hours' else interval '1 day' end
           returning * loop
    out := out || jsonb_build_array(jsonb_build_object('kind', 'soon', 'id', g.id, 'game', g.game, 'label', g.label, 'deadline', g.deadline,
      'to', case
        when g.game = 'daily-five' then (select coalesce(jsonb_agg(g.players[k]), '[]'::jsonb) from generate_series(1, cardinality(g.players)) k where coalesce((g.state #>> array['c', (k - 1)::text])::int, 0) < 5)
        when g.game = 'word-shake' then (select coalesce(jsonb_agg(g.players[k]), '[]'::jsonb) from generate_series(1, cardinality(g.players)) k
                                        where coalesce((g.state #>> array['c', (k - 1)::text])::int, 0) < coalesce(jsonb_array_length(g.state -> 'grids'), 1))
        when g.turn is not null then jsonb_build_array(g.turn) else '[]'::jsonb end));
  end loop;
  return out;
end $$;

revoke all on function public.jg_async_clock(), public.jg_async_expire(), public.jg_async_due(), public.jg_async_wg_stats(jsonb) from public, anon, authenticated;
grant execute on function public.jg_async_due() to service_role;
