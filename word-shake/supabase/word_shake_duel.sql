-- 📬 Word Shake challenges (word-shake/duel.js): two friends play the same grids, each whenever they like, and see who won once
-- both have finished. Needs word_shake.sql and stats/supabase/async_games.sql. Safe to run again.
--
-- A challenge is a row in jg_async_games: state { v: 1, cfg: { size, time, rounds, minLen, words, same }, grids: [[letters], …],
-- c: [rounds each has finished] }, and once both have finished everything, r: [[words of player 0, words of player 1] for each
-- round] and pts: [score, score]. Until then the words are only in the table below, which no page can read, so it really is blind.
-- A finished challenge also goes in word_shake_games, so it counts for stats, the Leaderboard, medals and Bricks.
create table if not exists public.word_shake_duels (
  game_id uuid not null references public.jg_async_games (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  plays jsonb not null default '[]'::jsonb,   -- one for each round started: { s: when, w: [words], d: true once finished }
  primary key (game_id, player_id)
);
alter table public.word_shake_duels enable row level security;
revoke all on public.word_shake_duels from anon, authenticated;

-- One round's words as they score: which player found it, whether both did, and its points. Must agree with score() in engine.js
-- (test/database.test.mjs checks).
create or replace function public.word_shake_duel_score(a jsonb, b jsonb, p_same text) returns table (k int, w text, shared boolean, pts int) language sql immutable set search_path = '' as $$
  with f as (select 0 as k, x as w from jsonb_array_elements_text(a) x union all select 1, x from jsonb_array_elements_text(b) x),
  s as (select f.k, f.w, count(*) over (partition by f.w) > 1 as shared, greatest(0, char_length(f.w) - 2) as p from f)
  select k, w, shared, case when shared then case when p_same = 'cross' then 0 else p end when p_same = 'double' then p * 2 else p end from s
$$;

-- p_n: the round I'm on (0 is the first). Without p_words it starts that round, and its clock. p_words: words I've found (they only
-- ever add up). p_done: the round is over. With only p_id it just looks. Gives back { game, mine: my own rounds, now: the server's clock }.
create or replace function public.word_shake_duel(p_id uuid, p_n int default null, p_words jsonb default null, p_done boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); g public.jg_async_games%rowtype; k int; mine jsonb; theirs jsonb; pl jsonb; done int; rounds int; minl int; same text;
  st jsonb; r jsonb; pts int[]; nm text; nowms bigint := floor(extract(epoch from clock_timestamp()) * 1000); gid text; i int;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from public.jg_async_games where id = p_id and game = 'word-shake' for update;
  if not found or not (me = any (g.players)) or cardinality(g.players) <> 2 or jsonb_typeof(g.state -> 'grids') is distinct from 'array'
    or jsonb_array_length(g.state -> 'grids') not between 1 and 5 then raise exception 'That challenge isn''t here any more.'; end if;
  k := array_position(g.players, me) - 1; rounds := jsonb_array_length(g.state -> 'grids');
  insert into public.word_shake_duels (game_id, player_id) values (p_id, me) on conflict do nothing;
  select plays into mine from public.word_shake_duels where game_id = p_id and player_id = me;
  if p_n is null or g.status <> 'active' then return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine, 'now', nowms); end if;
  if p_n not between 0 and rounds - 1 or (p_words is not null and (jsonb_typeof(p_words) <> 'array' or jsonb_array_length(p_words) > 1000)) then raise exception 'Bad round.'; end if;
  select count(*) into done from jsonb_array_elements(mine) x where x ? 'd';
  if p_n = done then   -- a round that's finished, or one that isn't next, changes nothing
    if jsonb_array_length(mine) = p_n then mine := mine || jsonb_build_array(jsonb_build_object('s', nowms, 'w', '[]'::jsonb)); end if;
    pl := mine -> p_n;
    if p_words is not null then
      minl := coalesce((g.state #>> '{cfg,minLen}')::int, 3);
      pl := pl || jsonb_build_object('w', (select coalesce(jsonb_agg(w order by n), '[]'::jsonb) from (
        select w, min(n) as n from (
          select x as w, n from jsonb_array_elements_text(pl -> 'w') with ordinality t (x, n)
          union all select x, 100000 + n from jsonb_array_elements_text(p_words) with ordinality t (x, n) where x ~ '^[a-z]{3,36}$' and char_length(x) >= minl) u
        group by w) v));
    end if;
    if p_done then pl := pl || '{"d": true}'::jsonb; end if;
    mine := jsonb_set(mine, array[p_n::text], pl);
    update public.word_shake_duels set plays = mine where game_id = p_id and player_id = me;
    if p_done then
      st := jsonb_set(jsonb_set(g.state, '{c}', case when jsonb_typeof(g.state -> 'c') = 'array' and jsonb_array_length(g.state -> 'c') = 2 then g.state -> 'c' else '[0, 0]'::jsonb end), array['c', k::text], to_jsonb(p_n + 1));
      select plays into theirs from public.word_shake_duels where game_id = p_id and player_id = g.players[2 - k];
      select name into nm from public.pinochle_players where id = me;
      if p_n < rounds - 1 then update public.jg_async_games set state = st, version = version + 1, updated_at = now() where id = p_id returning * into g;
      elsif (select count(*) from jsonb_array_elements(coalesce(theirs, '[]'::jsonb)) x where x ? 'd') < rounds then
        update public.jg_async_games set state = st, version = version + 1, updated_at = now(), last_mover = me, turn = g.players[2 - k],
          summary = left(coalesce(nm, 'Your friend') || ' has played. Your turn on the same letters!', 200) where id = p_id returning * into g;
      else
        same := coalesce(g.state #>> '{cfg,same}', 'cross');
        select jsonb_agg(case when k = 0 then jsonb_build_array(mine -> n -> 'w', theirs -> n -> 'w') else jsonb_build_array(theirs -> n -> 'w', mine -> n -> 'w') end order by n) into r from generate_series(0, rounds - 1) n;
        select array[coalesce(sum(s.pts) filter (where s.k = 0), 0), coalesce(sum(s.pts) filter (where s.k = 1), 0)]::int[] into pts
          from jsonb_array_elements(r) x cross join lateral public.word_shake_duel_score(x -> 0, x -> 1, same) s;
        update public.jg_async_games set state = st || jsonb_build_object('r', r, 'pts', to_jsonb(pts)), version = version + 1, updated_at = now(), last_mover = me, status = 'done', turn = null,
          winners = case when pts[1] = pts[2] then g.players else array[g.players[case when pts[1] > pts[2] then 1 else 2 end]] end,
          summary = 'Your Word Shake challenge is finished!' where id = p_id returning * into g;
        gid := 'duel-' || p_id;
        begin   -- a stats problem must never stop a challenge from finishing
          insert into public.word_shake_games (id, online, players, size, seconds, rounds, min_len, words, cancel, started_at, reported_by)
            values (gid, true, 2, (st #>> '{cfg,size}')::int, (st #>> '{cfg,time}')::int, rounds, coalesce((st #>> '{cfg,minLen}')::int, 3), case when st #>> '{cfg,words}' = 'all' then 'all' else 'everyday' end, same = 'cross', g.created_at, me);
          for i in 0..1 loop
            insert into public.word_shake_game_players (game_id, seat, player_id, name, score, place, words, unique_words, longest, best_round)
              select gid, i, g.players[i + 1], coalesce((select left(p.name, 24) from public.pinochle_players p where p.id = g.players[i + 1]), 'Player'), pts[i + 1], case when pts[i + 1] >= pts[2 - i] then 1 else 2 end,
                coalesce(sum(t.words), 0), coalesce(sum(t.uniq), 0), coalesce((array_agg(t.longest order by char_length(t.longest) desc nulls last))[1], ''), coalesce(max(t.got), 0)
              from (select count(*) as words, count(*) filter (where not s.shared) as uniq, left((array_agg(s.w order by char_length(s.w) desc))[1], 20) as longest, coalesce(sum(s.pts), 0) as got
                from jsonb_array_elements(r) with ordinality x (v, n) cross join lateral public.word_shake_duel_score(x.v -> 0, x.v -> 1, same) s where s.k = i group by x.n) t;
          end loop;
        exception when others then raise warning 'word shake challenge stats: %', sqlerrm;
        end;
      end if;
    end if;
  end if;
  return jsonb_build_object('game', public.jg_async_json(g, true), 'mine', mine, 'now', nowms);
end $$;

revoke all on function public.word_shake_duel(uuid, int, jsonb, boolean), public.word_shake_duel_score(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.word_shake_duel(uuid, int, jsonb, boolean) to authenticated;
