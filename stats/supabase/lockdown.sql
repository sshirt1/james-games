-- 🔒 Lock down: who can run which database functions (security review, Dec 31, 2026).
-- Safe to run more than once. It only changes who may call functions and drops read rules that do nothing today;
-- it changes no function's code, no table and no data.
--
-- What a visitor's browser can reach today: every James Games table has row level security on and gives browsers
-- no access at all, so everything goes through functions. Those functions already check who is calling
-- (auth.uid()) before they write or show anything private. This file closes the few gaps the review found:
--
--   1. Three stats helpers anyone could call, even without signing in: bingo_summary, draw_guess_summary and
--      doodle_telephone_summary. Given any account's id they gave that player's games, wins and win rate,
--      ignoring 🙈 Hide me and friends-only standings. Every other game's *_summary is already locked like this.
--   2. Functions the site never calls (left over from earlier versions, or helpers only other functions use).
--      Checked against main on Dec 31 after #269: Brain Wager's brain_wager_peek, brain_wager_invite and
--      brain_wager_invite_dismiss are used by group challenges, so they stay as they are.
--   3. *_stats(p): they return nothing unless you're signed in and p is you or a friend, and the site only calls
--      them when signed in, so signed-out visitors don't need them.
--   4. Small helpers with no fixed search_path (the database's warning list).
--   5. Old "everyone can read" rules on the game result tables. They do nothing now (browsers can't read those
--      tables at all), but they would open every result to everyone if a table were ever shared again.
--
-- Left open on purpose for signed-out visitors (the site needs them, and each shows only what's meant to be public
-- or only touches the caller's own counts): the *_leaderboard() functions (they return only you and your friends,
-- so nothing when signed out), the 🌟 trophies and medals, usage and arrival counts, the message meter, live
-- spots, problem reports, 💬 Feedback, room codes, share links (Doodle albums, My House, Color Corner, Dragon
-- Speller lists, challenge links), the daily puzzles' counts, game nights for guests, names and avatars (jg_people),
-- popular games and game lengths.
--
-- Guests who tap "Play as a guest" are signed in (anonymous sign-in), so nothing here changes what they can do.
-- The database's own timers run as the owner and the jg-push function uses the service role; both keep working.

do $$
declare f text;
begin
  -- 1 and 2: no browser at all (only other functions, timers and the service role)
  foreach f in array array[
    'public.bingo_summary(uuid)', 'public.draw_guess_summary(uuid)', 'public.doodle_telephone_summary(uuid)',
    'public.dream_house_load()', 'public.jg_messages_summary()',
    'public.jg_can_see(uuid)', 'public.jg_hidden_from_me(uuid)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', f);
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;

  -- 3: signed in only (this includes guests, who are signed in anonymously)
  foreach f in array array[
    'bingo', 'brain_wager', 'capture_the_flag', 'casino', 'chinese_patience', 'dogdoku_race', 'doodle_telephone',
    'draw_guess', 'echo_cave', 'family_game', 'fill_the_blank', 'gem_hunt', 'germ_patrol', 'hearts', 'if_you_were',
    'island_builders', 'letter_dash', 'letter_lists', 'mind_match', 'mind_meter', 'pinochle', 'secret_agents',
    'spades', 'tiletycoon', 'two_truths', 'word_garden', 'word_shake', 'yaniv'
  ] loop
    if to_regprocedure('public.' || f || '_stats(uuid)') is not null then
      execute format('revoke all on function public.%I(uuid) from public, anon', f || '_stats');
      execute format('grant execute on function public.%I(uuid) to authenticated, service_role', f || '_stats');
    end if;
  end loop;

  -- 4: a fixed search_path (they only use public tables and built-in functions)
  foreach f in array array[
    'public.jg_group_new_code_text()', 'public.brain_wager_status(public.brain_wager_rounds)', 'public.brain_wager_typos(text, text)',
    'public.pocket_pet_care(public.pocket_pet_pets, date)', 'public.pocket_pet_catalog()', 'public.pocket_pet_clean_look(jsonb)',
    'public.pocket_pet_clean_name(text)', 'public.pocket_pet_settle(public.pocket_pet_pets, timestamptz)', 'public.pocket_pet_tz(text)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s set search_path = public, extensions, pg_temp', f);
    end if;
  end loop;
end $$;

-- 5: the old "everyone can read" rules on result tables (James Games tables only). Browsers read only
-- pinochle_players directly (its own row) and watch jg_async_games live; neither rule is one of these.
do $$
declare r record;
begin
  for r in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and cmd = 'SELECT' and qual = 'true'
      and (tablename ~ '_(games|game_players|rounds)$'
           or tablename in ('dogdoku_progress', 'dogdoku_results', 'letter_dash_solo', 'jg_medals', 'jg_medal_defs'))
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- Check (should list nothing from steps 1 and 3):
--   select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
--     and (p.proname like '%\_summary' or p.proname like '%\_stats' or p.proname in ('jg_can_see', 'jg_hidden_from_me'));
