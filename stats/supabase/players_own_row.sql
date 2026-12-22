-- James Games: let a signed-in player read their own name and avatar from pinochle_players.
--
-- pinochle/js/account.js loads the player's own row on every page. The policy pinochle_read already limits the table to
-- that one row (id = auth.uid()), but the authenticated role had no SELECT on it, so every request was refused (403).
--
-- Only these three columns, and only for signed-in players. The policy still picks the row, so nobody can read anyone
-- else's; anon still has no access, and created_at, hidden and showcase stay reachable only through functions.
--
-- Run it once in Supabase (SQL Editor → New query → paste → Run). It is safe to run again.

begin;
do $$ begin
  -- stop if the row rule isn't there: without it this grant would show every player to every player
  if not (select relrowsecurity from pg_class where oid = 'public.pinochle_players'::regclass)
     or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pinochle_players') <> 1
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pinochle_players'
                    and policyname = 'pinochle_read' and cmd = 'SELECT' and qual = '(id = auth.uid())') then
    raise exception 'pinochle_players is not limited to your own row; nothing was changed';
  end if;
end $$;
grant select (id, name, avatar) on public.pinochle_players to authenticated;
commit;
