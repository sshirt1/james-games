-- Word Garden: family stats (games, wins, best words, Full Blooms) for the Leaderboard page and medals.
-- Needs pinochle/supabase/pinochle.sql (the family accounts) and stats/supabase/async_games.sql (online games)
-- in the same Supabase project. Run this whole file once, after async_games.sql:
-- Supabase → SQL Editor → New query → paste → Run. Safe to run again. Then run stats/supabase/medals.sql again
-- so Word Garden gets its medals.
--
-- Online games are counted by the database itself when they end (a trigger on jg_async_games reads the
-- finished game's state). Games against the computer are sent by the game (word_garden_report_game).

-- ---------------------------------------------------------------- tables
create table if not exists public.word_garden_games (
  id text primary key,                 -- the online game's id, or 'solo-…' for a game against the computer
  mode text not null check (mode in ('online', 'solo')),
  layout text not null,                -- small / big
  players int not null check (players between 2 and 4),
  reason text,                         -- out (someone used all their tiles) / passes / resign
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);

create table if not exists public.word_garden_game_players (
  game_id text not null references public.word_garden_games (id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  player_id uuid references public.pinochle_players (id) on delete set null, -- null = the computer
  name text not null,
  is_bot boolean not null default false,
  score int not null default 0,
  won boolean not null,
  plays int not null default 0,        -- turns they played a word
  words int not null default 0,        -- words made (cross words count too)
  bingos int not null default 0,       -- 🌈 Full Blooms: all 7 tiles in one go
  best_word text,                      -- their best move's main word
  best_pts int not null default 0,     -- and its points
  primary key (game_id, seat)
);
create index if not exists word_garden_gp_player on public.word_garden_game_players (player_id);

alter table public.word_garden_games enable row level security;
alter table public.word_garden_game_players enable row level security;
drop policy if exists word_garden_read on public.word_garden_games;
drop policy if exists word_garden_read on public.word_garden_game_players;
create policy word_garden_read on public.word_garden_games for select using (true);
create policy word_garden_read on public.word_garden_game_players for select using (true);

-- ---------------------------------------------------------------- saving a finished game
-- s: the game's state (word-garden/engine.js): players [{id,name,bot}], scores, over {winners, reason}, stats [{plays,words,bingos,best}].
-- ids: which player ids may be saved as family accounts (anything else is saved as a name only).
create or replace function public.word_garden_save(p_id text, p_mode text, s jsonb, ids uuid[], reporter uuid, p_started timestamptz)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  k int;
  pl jsonb;
  st jsonb;
  pid uuid;
  n int := jsonb_array_length(coalesce(s -> 'players', '[]'));
begin
  if n < 2 or n > 4 or s -> 'over' is null or jsonb_typeof(s -> 'over') <> 'object' then return false; end if;
  insert into word_garden_games (id, mode, layout, players, reason, started_at, reported_by)
  values (p_id, p_mode, coalesce(s ->> 'layout', 'small'), n, s #>> '{over,reason}', p_started, reporter)
  on conflict (id) do nothing;
  if not found then return false; end if;   -- already saved
  for k in 0 .. n - 1 loop
    pl := s -> 'players' -> k;
    st := coalesce(s -> 'stats' -> k, '{}');
    pid := null;
    begin pid := (pl ->> 'id')::uuid; exception when others then pid := null; end;
    if pid is not null and not (pid = any (ids) and exists (select 1 from pinochle_players where id = pid)) then pid := null; end if;
    insert into word_garden_game_players (game_id, seat, player_id, name, is_bot, score, won, plays, words, bingos, best_word, best_pts)
    values (p_id, k, pid, left(coalesce(pl ->> 'name', '?'), 40), coalesce(pl ->> 'bot', '') <> '',
      least(greatest(coalesce((s -> 'scores' ->> k)::int, 0), -9999), 9999),
      coalesce(s #> '{over,winners}', '[]') @> to_jsonb(k),
      least(greatest(coalesce((st ->> 'plays')::int, 0), 0), 999),
      least(greatest(coalesce((st ->> 'words')::int, 0), 0), 9999),
      least(greatest(coalesce((st ->> 'bingos')::int, 0), 0), 99),
      left(st #>> '{best,w}', 15),
      least(greatest(coalesce((st #>> '{best,pts}')::int, 0), 0), 999));
  end loop;
  return true;
end $$;

-- Online games: saved when the game ends.
create or replace function public.word_garden_async_done()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.game = 'word-garden' and new.status = 'done' and old.status = 'active' then
    begin
      perform word_garden_save(new.id::text, 'online', new.state, new.players, new.last_mover, new.created_at);
    exception when others then null; -- a stats problem must never stop the last move from being saved
    end;
  end if;
  return null;
end $$;
drop trigger if exists word_garden_done on public.jg_async_games;
create trigger word_garden_done after update on public.jg_async_games
  for each row execute function public.word_garden_async_done();

-- Games against the computer: g = { id, startedAt, state }. Only your own seat counts as your account.
create or replace function public.word_garden_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  s jsonb := g -> 'state';
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^solo-[A-Za-z0-9-]{4,60}$' then raise exception 'Bad game id.'; end if;
  if not exists (select 1 from jsonb_array_elements(s -> 'players') p where p ->> 'id' = me::text) then raise exception 'You aren''t in this game.'; end if;
  if (select count(*) from word_garden_games where reported_by = me and ended_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many games saved. Try again later.';
  end if;
  return jsonb_build_object('ok', word_garden_save(gid, 'solo', s, array[me], me, (g ->> 'startedAt')::timestamptz));
end $$;

-- ---------------------------------------------------------------- stats
create or replace function public.word_garden_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select gp.*, g.mode, g.ended_at from word_garden_game_players gp join word_garden_games g on g.id = gp.game_id where gp.player_id = p)
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'wins', (select count(*) from mine where won),
    'winPct', (select round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) from mine),
    'onlineGames', (select count(*) from mine where mode = 'online'),
    'onlineWins', (select count(*) from mine where mode = 'online' and won),
    'bestScore', (select coalesce(max(score), 0) from mine),
    'bestWord', (select coalesce(max(best_pts), 0) from mine),
    'bestWordText', (select best_word from mine order by best_pts desc nulls last, ended_at limit 1),
    'words', (select coalesce(sum(words), 0) from mine),
    'bingos', (select coalesce(sum(bingos), 0) from mine),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.word_garden_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', word_garden_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.ended_at, g.mode, g.layout, me.won, me.score, me.best_word, me.best_pts,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'score', q.score, 'won', q.won) order by q.seat)
             from word_garden_game_players q where q.game_id = g.id) as players
        from word_garden_game_players me join word_garden_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- [{ id, name, games, wins, winPct, bestScore, bestWord, bingos, words, ... }]
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.word_garden_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'wins')::int desc, coalesce((x ->> 'winPct')::numeric, 0) desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || word_garden_summary(pl.id) as x
    from pinochle_players pl
    where (exists (select 1 from word_garden_game_players gp where gp.player_id = pl.id))
  ) s;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.word_garden_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(word_garden_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.word_garden_leaderboard_all() from public, anon, authenticated;

revoke all on function public.word_garden_save(text, text, jsonb, uuid[], uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.word_garden_async_done() from public, anon, authenticated;
revoke all on function public.word_garden_report_game(jsonb) from public, anon;
grant execute on function public.word_garden_report_game(jsonb) to authenticated;
revoke all on function public.word_garden_summary(uuid) from public, anon, authenticated;  -- only used by the stats functions
revoke all on function public.word_garden_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.word_garden_stats(uuid) to authenticated;
grant execute on function public.word_garden_leaderboard() to anon, authenticated;
