-- James Games: 🎯 Mind Meter's 📬 challenges are a 🤝 team game (mind-meter/duel.js, pinochle/js/turns.js): both score together.
--   * ⚔️ records: jg_rivals() leaves Mind Meter out, like Draw & Guess and Mind Match (rivals.sql has it too).
--   * nobody wins a team game, also when it ends by ⏰ time running out or 🏳️ someone stopping it, so no "🏆 You win!" and no
--     win Bricks. Only games started as a team game (state.m set); ones started before Dec 31, 2026 keep their winners.
-- Changes jg_rivals() as it is now, only adding 'mind-meter' to its list of team games. Safe to run again.
create or replace function public.mind_meter_no_winner() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and new.state ? 'm' then new.winners := '{}'; end if;
  return new;
end $$;
drop trigger if exists mind_meter_no_winner on public.jg_async_games;
create trigger mind_meter_no_winner before update on public.jg_async_games for each row when (new.game = 'mind-meter') execute function public.mind_meter_no_winner();
revoke all on function public.mind_meter_no_winner() from public, anon, authenticated;

do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'jg_rivals' and p.pronamespace = 'public'::regnamespace;
  if d is not null and position('''mind-meter''' in d) = 0 then
    if position('''mind-match'')' in d) = 0 then raise exception 'jg_rivals has changed: leave mind-meter out of it by hand'; end if;
    execute replace(d, '''mind-match'')', '''mind-match'', ''mind-meter'')');
  end if;
end $$;
