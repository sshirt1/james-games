-- James Games: 📬 head-to-head records in challenges between two friends (pinochle/js/rivals.js).
-- Every challenge (Bonus Round, Cryptograms, Calc Quest, Daily Five, Word Shake, Treat Tray, a two-player Word Garden game
-- and any new game with challenges) is a row in jg_async_games (stats/supabase/async_games.sql), and a finished one has its
-- winners. This counts them, only for the games you played yourself, so it shows nothing about anyone else's games.
-- Every two-player game there counts, so a new game with challenges needs no change here (Dec 31, 2026: there used to be a list).
-- Except team games, where both players score together and nobody wins: Draw & Guess's take turns ('draw-guess'), Mind Match's challenges ('mind-match'), Mind Meter's ('mind-meter') and Letter Lists' ('letter-lists').
--
-- jg_rivals(game) gives one line for each friend you've finished a challenge with in that game:
--   [{ game, id: the other player, w: your wins, l: their wins, t: ties, s: 'w' | 'l' | 't' (how the last one went),
--      n: how many in a row went that way, at: when the last one ended }]
-- jg_rivals() with no game gives the same for each game, plus a line with game '*' for all of them together.
-- A challenge someone ended early counts as a win for the other player, as it does everywhere else. 🔁 In a match (matches.sql) each round
-- is a row by itself, and a round stopped by End match (state.ended, no winners) counts for nobody.
-- 🕵️ Secret Agents is played together, not against each other: w is missions won together and l missions lost together
-- (one that was ended early or ran out of time doesn't count), and it isn't in the '*' line.
-- Needs stats/supabase/async_games.sql. Safe to run again.

create or replace function public.jg_rivals(p_game text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (
    select g.game, (select u from unnest(g.players) u where u <> auth.uid() limit 1) as other,
      case when g.game = 'secret-agents' then case when coalesce(cardinality(g.winners), 0) = 2 then 'w' else 'l' end
           when coalesce(cardinality(g.winners), 0) <> 1 then 't' when auth.uid() = any (g.winners) then 'w' else 'l' end as o,
      g.updated_at as at
    from jg_async_games g
    where g.status = 'done' and auth.uid() = any (g.players) and not (g.state ? 'ended' and coalesce(cardinality(g.winners), 0) = 0) and cardinality(g.players) = 2 and g.game not in ('draw-guess', 'letter-lists', 'mind-match', 'mind-meter')   -- 🤝 team games: you play together, so nobody wins
      and not (g.game = 'secret-agents' and g.state ? 'quit')
      and (p_game is null or g.game = p_game)
  ), a as (
    select game, other, o, at from f union all select '*', other, o, at from f where p_game is null and game <> 'secret-agents'
  ), r as (
    select a.*, row_number() over w as rn, first_value(o) over w as lo from a
    window w as (partition by game, other order by at desc)
  ), s as (
    select game, other, count(*) filter (where o = 'w') as w, count(*) filter (where o = 'l') as l, count(*) filter (where o = 't') as t,
      max(lo) as lo, coalesce(min(rn) filter (where o <> lo) - 1, count(*)) as n, max(at) as last
    from r group by game, other
  )
  select coalesce(jsonb_agg(jsonb_build_object('game', game, 'id', other, 'w', w, 'l', l, 't', t, 's', lo, 'n', n, 'at', last) order by last desc), '[]'::jsonb)
  from s where other is not null;
$$;
revoke all on function public.jg_rivals(text) from public, anon;
grant execute on function public.jg_rivals(text) to authenticated;
