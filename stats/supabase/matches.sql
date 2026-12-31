-- James Games: 🔁 ongoing matches (Dec 31, 2026, owner's choice). A head-to-head challenge (Bonus Round, Cryptograms, Calc Quest,
-- Treat Tray, Sudogku, Comet Keys, Two Truths, Daily Five, Word Shake) is no longer best of 3, 5 or 7: it's a match that keeps going
-- as long as both play. Each round is its own row in jg_async_games, joined to the others by state.match (pinochle/js/match.js):
--   { id: the match, n: rounds finished before this one, w: [wins of seat 0, seat 1], t: ties, at: the day it started }
-- So every round counts by itself in the ⚔️ records (jg_rivals needs no list), pays 🧱 Bricks and has its own ⏰ time limit.
-- This changes, each as it is live now (the same changes are in async_games.sql, time_limits.sql, rivals.sql and bricks.sql):
--   * jg_async_json(): lists without states (the ⚔️ Challenges page) still carry the match: match = state.match plus end (who ended it).
--   * jg_async_expire(): a next round of a match that nobody has played yet just disappears: the match goes quiet and nobody
--     loses. One that somebody started runs out as usual: whoever stopped loses that round. (A match's first round: as before.)
--   * jg_rivals(): a round stopped by 🏁 End match (state.ended, no winners) counts for nobody. Rounds already played still count.
--   * jg_brick_duel(): one round of a match pays (smaller amounts: 'round' and 'round_win' in jg_brick_rules).
--   * jg_async_end(id): 🏁 End match, for either player. An unfinished round stops and counts for nobody; on a finished one it
--     only marks the match over.
--   * one row per round of a match (a unique index), so two players picking up a quiet match at once can't make two.
-- Old best-of challenges (no state.match) are played out under the old rules. Needs async_games.sql, time_limits.sql, rivals.sql
-- and bricks.sql. Safe to run again.

insert into public.jg_brick_rules (key, n, note) values
  ('round', 2, 'a round of a challenge match'), ('round_win', 2, 'more for winning the round')
on conflict (key) do nothing;

create unique index if not exists jg_async_games_match_round on public.jg_async_games ((state #>> '{match,id}'), (state #>> '{match,n}')) where state ? 'match';

do $$
declare d text;
begin
  -- the match in lists without states
  select pg_get_functiondef('public.jg_async_json(public.jg_async_games, boolean)'::regprocedure) into d;
  if position('''match''' in d) = 0 then
    if position('case when with_state then jsonb_build_object(''state'', g.state) else' in d) = 0 then raise exception 'jg_async_json has changed: add the match by hand'; end if;
    execute replace(d, 'case when with_state then jsonb_build_object(''state'', g.state) else',
      'case when with_state then jsonb_build_object(''state'', g.state) when g.state ? ''match'' then jsonb_build_object(''match'', (g.state -> ''match'') || jsonb_build_object(''end'', g.state -> ''ended'')) else');
  end if;

  -- a next round nobody has played: gone, and the match goes quiet
  select pg_get_functiondef('public.jg_async_expire()'::regprocedure) into d;
  if position('🔁' in d) = 0 then
    if position('if not (g.players <@ g.moved) then delete from jg_async_games where id = g.id; continue; end if;' in d) = 0 then raise exception 'jg_async_expire has changed: add matches by hand'; end if;
    execute replace(d, 'if not (g.players <@ g.moved) then delete from jg_async_games where id = g.id; continue; end if;',
      'if g.state ? ''match'' and coalesce(g.state #>> ''{match,n}'', ''0'') <> ''0'' and exists (select 1 from jg_async_games p where p.id <> g.id and p.state #>> ''{match,id}'' = g.state #>> ''{match,id}'' and p.players @> g.players and g.players @> p.players) then
      -- 🔁 the next round of a match (matches.sql): nobody has played it yet, so it just goes and the match goes quiet
      if g.version <= 1 then delete from jg_async_games where id = g.id; continue; end if;
    elsif not (g.players <@ g.moved) then delete from jg_async_games where id = g.id; continue; end if;');
  end if;

  -- a round stopped by End match counts for nobody
  select pg_get_functiondef('public.jg_rivals(text)'::regprocedure) into d;
  if position('''ended''' in d) = 0 then
    if position('where g.status = ''done'' and auth.uid() = any (g.players)' in d) = 0 then raise exception 'jg_rivals has changed: leave ended rounds out by hand'; end if;
    execute replace(d, 'where g.status = ''done'' and auth.uid() = any (g.players)',
      'where g.status = ''done'' and auth.uid() = any (g.players) and not (g.state ? ''ended'' and coalesce(cardinality(g.winners), 0) = 0)');
  end if;

  -- one round of a match pays Bricks
  select pg_get_functiondef('public.jg_brick_duel()'::regprocedure) into d;
  if position('round_win' in d) = 0 then
    if position('or jsonb_array_length(new.state -> ''r'') < 2' in d) = 0 or position('public.jg_brick_rule(''game'')' in d) = 0 or position('public.jg_brick_rule(''win'')' in d) = 0 then
      raise exception 'jg_brick_duel has changed: pay match rounds by hand'; end if;
    d := replace(d, 'or jsonb_array_length(new.state -> ''r'') < 2', 'or (jsonb_array_length(new.state -> ''r'') < 2 and not new.state ? ''match'')');
    d := replace(d, 'public.jg_brick_rule(''game'')', 'public.jg_brick_rule(case when new.state ? ''match'' and new.game <> ''daily-five'' then ''round'' else ''game'' end)');
    d := replace(d, 'public.jg_brick_rule(''win'')', 'public.jg_brick_rule(case when new.state ? ''match'' and new.game <> ''daily-five'' then ''round_win'' else ''win'' end)');
    execute d;
  end if;
end $$;

-- 🏁 End match (either player, any time). An unfinished round stops for both and counts for nobody (no winners, so no record,
-- Bricks or medals); on a finished round (a quiet match) it only marks the match as over. Gives back the row.
create or replace function public.jg_async_end(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g jg_async_games; k int; nm text;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from jg_async_games where id = p_id for update;
  if not found or not (me = any (g.players)) then raise exception 'That challenge isn''t here any more.'; end if;
  if not (g.state ? 'match') then raise exception 'That isn''t a match.'; end if;
  k := array_position(g.players, me) - 1;
  if g.status = 'active' then
    select name into nm from pinochle_players where id = me;
    update jg_async_games set status = 'done', turn = null, winners = null, state = state || jsonb_build_object('quit', k, 'ended', k),
      version = version + 1, last_mover = me, updated_at = now(), summary = left(coalesce(nm, 'Your friend') || ' ended the match.', 200)
    where id = p_id returning * into g;
  elsif not (g.state ? 'ended') then
    update jg_async_games set state = state || jsonb_build_object('ended', k), version = version + 1 where id = p_id returning * into g;
  end if;
  return jg_async_json(g, true);
end $$;
revoke all on function public.jg_async_end(uuid) from public, anon;
grant execute on function public.jg_async_end(uuid) to authenticated;
