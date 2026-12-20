-- James Games: let a grown-up give a player a new PIN when they forget theirs.
--
-- Run this whole file ONCE in Supabase (SQL Editor → New query → paste → Run).
-- After that, to reset someone's PIN, open the SQL Editor and run one line, for example:
--
--     select pinochle_admin_reset_pin('Danny', '5678');
--
-- Use the player's name as it shows on the Leaderboard (capital letters don't matter).
-- Tell them the new PIN; they can sign in with it straight away in any of the games.
--
-- Only someone signed in to the Supabase dashboard can run it: the website itself
-- (signed in or not) is not allowed to call this function.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.pinochle_admin_reset_pin(p_name text, p_pin text)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  who uuid;
  nm text;
begin
  select id, name into who, nm from pinochle_players where lower(name) = lower(btrim(coalesce(p_name, '')));
  if who is null then
    raise exception 'No player called "%". Check the spelling on the Leaderboard.', p_name;
  end if;
  if char_length(coalesce(p_pin, '')) < 4 then
    raise exception 'The new PIN must be at least 4 characters.';
  end if;
  -- the games sign in with the password "clabyosh-<PIN>" (see pinochle/js/account.js)
  update auth.users
     set encrypted_password = extensions.crypt('clabyosh-' || p_pin, extensions.gen_salt('bf')),
         updated_at = now()
   where id = who;
  -- sign them out everywhere, in case someone else was using the account
  delete from auth.refresh_tokens where user_id = who::text;
  delete from auth.sessions where user_id = who;
  return 'New PIN set for ' || nm || '. They can sign in with it now.';
end $$;

revoke all on function public.pinochle_admin_reset_pin(text, text) from public, anon, authenticated;
