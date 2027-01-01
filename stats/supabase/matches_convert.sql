-- James Games: 🔁 turn the best-of challenges still being played into ongoing matches (James, Jan 1, 2027: "convert all of these
-- just to that scoring system now"). Run once, after matches.sql. Safe to run again: it only touches challenges without a match.
--
-- For every active head-to-head challenge that is still best of 3, 5 or 7 (no state.match):
--   * Bonus Round, Cryptograms, Calc Quest, Treat Tray, Sudogku, Comet Keys (pinochle/js/duel.js): every round both players
--     finished becomes a finished round of the match (its own row, with its winner, so it counts in the ⚔️ record), and the
--     challenge itself becomes the match's next round: the round being played carries on (clocks and all), or the next one
--     is ready for whoever's turn it was. The head start stays.
--   * Two Truths (pinochle/js/turns.js): every pair (one made and guessed by each) becomes a finished round the same way,
--     and what's left of the pair being played carries on as the next round.
--   * Daily Five and Word Shake: both already play a challenge as one set of words or letters, so it just becomes round 1
--     of a match (a Word Shake challenge with 3 grids stays one round of 3 grids; the rounds after it have one).
-- 🔗 Links nobody has taken yet become matches too. Finished best-of challenges stay as they were.
-- The finished rounds made here pay no 🧱 Bricks (nothing was paid for them before either): Bricks come from the rounds ahead.
-- The challenges that change get a new version, so a page still showing the old challenge reloads it before its next move.

do $$
declare
  g record; S jsonb; r jsonb; q jsonb; o jsonb; rest jsonb; mt jsonb; mid text; day text; nm text[];
  f int; len int; i int; j int; w0 int; w1 int; ties int; win int; st int; a numeric; b numeric; hs numeric; hb int;
  conv int := 0; made int := 0; offers int := 0;
begin
  for g in select * from jg_async_games
    where status = 'active' and not (state ? 'match') and cardinality(players) = 2 and state ->> 'v' = '1'
      and game in ('bonus-round', 'cryptograms', 'calc-quest', 'treat-tray', 'dogdoku', 'comet-keys', 'two-truths', 'daily-five', 'word-shake')
    order by created_at for update
  loop
    S := g.state; mid := substr(md5('jgmatch' || g.id::text), 1, 16); day := to_char(g.created_at at time zone 'America/Chicago', 'YYYY-MM-DD');
    nm := array[coalesce((select name from pinochle_players where id = g.players[1]), 'Player 1'), coalesce((select name from pinochle_players where id = g.players[2]), 'Player 2')];
    w0 := 0; w1 := 0; ties := 0; f := 0;

    if g.game in ('daily-five', 'word-shake') then
      -- one set of words or letters: round 1 of a match
      if g.game = 'word-shake' and jsonb_typeof(S -> 'grids') is distinct from 'array' then continue; end if;
      update jg_async_games set state = state || jsonb_build_object('match', jsonb_build_object('id', mid, 'n', 0, 'w', jsonb_build_array(0, 0), 't', 0, 'at', day))
      where id = g.id;
      conv := conv + 1; continue;
    end if;

    if jsonb_typeof(S -> 'r') is distinct from 'array' then continue; end if;
    if g.game = 'two-truths' and (S ? 'm' or S ->> 't' is distinct from 'turns') then continue; end if;   -- 🤝 team games stay as they are
    r := S -> 'r'; len := jsonb_array_length(r);
    o := coalesce(S -> 'o', '{}'::jsonb) || '{"rounds": 1}'::jsonb;
    hs := case when coalesce((S #>> '{o,hs}')::numeric, 0) > 0 and S #>> '{o,hb}' in ('0', '1') then (S #>> '{o,hs}')::numeric else 0 end;
    hb := case when hs > 0 then (S #>> '{o,hb}')::int end;

    loop
      -- the next finished round, and who won it (0, 1, or -1 for a tie); stop at the first one that isn't finished
      if g.game = 'two-truths' then
        exit when 2 * f + 1 >= len or r -> (2 * f) -> 'a' is null or r -> (2 * f) -> 'a' = 'null'::jsonb or r -> (2 * f + 1) -> 'a' is null or r -> (2 * f + 1) -> 'a' = 'null'::jsonb;
        q := jsonb_build_array(r -> (2 * f), r -> (2 * f + 1));
        a := 0; b := 0;
        for j in 0..1 loop a := a + coalesce((q -> j #>> '{p,0}')::numeric, 0); b := b + coalesce((q -> j #>> '{p,1}')::numeric, 0); end loop;
        win := case when a = b then -1 when a > b then 0 else 1 end;
      else
        exit when f >= len or coalesce(r -> f #>> '{t,0}', 'null') = 'null' or coalesce(r -> f #>> '{t,1}', 'null') = 'null';
        q := jsonb_build_array(r -> f);
        -- duel.js roundWinner(): given up is -1; a head start takes its seconds off that seat's time
        a := (r -> f #>> '{t,0}')::numeric; b := (r -> f #>> '{t,1}')::numeric;
        if hb = 0 and a >= 0 then a := greatest(0, a - hs * 1000); end if;
        if hb = 1 and b >= 0 then b := greatest(0, b - hs * 1000); end if;
        win := case when a = b then -1 when a < 0 then 1 when b < 0 then 0 when a < b then 0 else 1 end;
      end if;
      mt := jsonb_build_object('id', mid, 'n', f, 'w', jsonb_build_array(w0, w1), 't', ties, 'at', day);
      insert into jg_async_games (game, label, players, turn, status, state, version, summary, winners, created_by, created_at, updated_at, limit_hours, pushed)
      values (g.game, g.label, g.players, null, 'done',
        case when g.game = 'two-truths' then jsonb_build_object('v', 1, 't', 'turns', 'o', o, 'r', q, 'match', mt)
             else jsonb_build_object('v', 1, 'o', o, 'sn', coalesce(S -> 'sn', '["", ""]'::jsonb), 'r', q, 'match', mt) end,
        2, case when win < 0 then 'Round ' || (f + 1) || ' was a tie' else nm[win + 1] || ' won round ' || (f + 1) end,
        case when win < 0 then g.players else array[g.players[win + 1]] end,
        g.created_by, g.created_at - make_interval(secs => 60 - f), g.updated_at - make_interval(secs => 60 - f), g.limit_hours, 2);   -- just before it, in order
      made := made + 1;
      if win = 0 then w0 := w0 + 1; elsif win = 1 then w1 := w1 + 1; else ties := ties + 1; end if;
      f := f + 1;
    end loop;

    -- what's left is the match's next round
    if g.game = 'two-truths' then
      select coalesce(jsonb_agg(x order by k), '[]'::jsonb) into rest from jsonb_array_elements(r) with ordinality e(x, k) where k > 2 * f;
      -- turns.js next(): whoever guessed last makes the first one
      st := case when jsonb_array_length(rest) > 0 then (rest -> 0 ->> 'by')::int when len > 0 then 1 - (r -> (len - 1) ->> 'by')::int end;
    else
      select coalesce(jsonb_agg(x order by k), '[]'::jsonb) into rest from jsonb_array_elements(r) with ordinality e(x, k) where k > f;
      st := case when jsonb_array_length(rest) > 0 then (rest -> 0 ->> 'by')::int end;
    end if;
    st := coalesce(st, array_position(g.players, g.turn) - 1, f % 2);
    update jg_async_games set
      state = state || jsonb_build_object('o', o, 'r', rest, 'st', st, 'match', jsonb_build_object('id', mid, 'n', f, 'w', jsonb_build_array(w0, w1), 't', ties, 'at', day)),
      version = version + 1
    where id = g.id;
    conv := conv + 1;
  end loop;

  -- 🔗 links nobody has taken yet
  if to_regclass('public.jg_async_offers') is not null then
  update jg_async_offers set state = state
    || case when game in ('daily-five', 'word-shake') then '{}'::jsonb else jsonb_build_object('o', coalesce(state -> 'o', '{}'::jsonb) || '{"rounds": 1}'::jsonb) end
    || jsonb_build_object('match', jsonb_build_object('id', substr(md5('jgmatch' || token), 1, 16), 'n', 0, 'w', jsonb_build_array(0, 0), 't', 0, 'at', to_char(now() at time zone 'America/Chicago', 'YYYY-MM-DD')))
  where taken_by is null and expires_at > now() and not (state ? 'match') and state ->> 'v' = '1'
    and (game in ('bonus-round', 'cryptograms', 'calc-quest', 'treat-tray', 'dogdoku', 'comet-keys', 'daily-five', 'word-shake')
      or (game = 'two-truths' and not (state ? 'm')));
  get diagnostics offers = row_count;
  end if;
  raise notice '🔁 % challenges became matches, % finished rounds made, % links changed', conv, made, offers;
end $$;
