-- ✏️ Change my name (⚙️ My account on the 👤 Profile page): a player picks a new account name and keeps everything.
-- Run this whole file in Supabase (SQL Editor → New query → paste → Run), after pinochle/supabase/pinochle.sql.
-- Safe to run again.
--
-- Stats, medals, friends, pets and groups all belong to the account's id, which never changes. But people sign in with
-- their name: account.js turns it into a pretend email address, so the sign-in address has to change along with the name.

-- The sign-in address for a name. Must stay in step with emailFor() in pinochle/js/account.js
-- (stats/test/change-name.test.mjs checks that both agree).
create or replace function public.jg_name_email(p_name text)
returns text
language sql stable set search_path = public as $$
  with a as (select lower(btrim(coalesce(p_name, ''))) as n),
  b as (select n, regexp_replace(regexp_replace(n, '[^a-z0-9]+', '-', 'g'), '^-+|-+$', '', 'g') as slug from a)
  select case when length(slug) < 2 or slug <> regexp_replace(n, '\s+', '-', 'g')
    then 'u' || encode(convert_to(n, 'UTF8'), 'hex') else slug end || '@players.clabyosh-pinochle.app' from b;
$$;
revoke all on function public.jg_name_email(text) from public, anon, authenticated;

-- p_email is the address the player's device will use to sign in with the new name. It's only compared: if the two
-- ever worked it out differently (a rare letter), nothing changes, so nobody gets locked out.
create or replace function public.jg_change_name(p_name text, p_email text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  mail text := jg_name_email(n);
  was text;
  old_mail text;
  t text;
  res jsonb;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if char_length(n) < 2 or char_length(n) > 20 then raise exception 'Name must be 2–20 characters.'; end if;
  select name into was from pinochle_players where id = me for update;
  select email into old_mail from auth.users where id = me;
  -- only James Games accounts (this Supabase project has other apps' accounts too, with real email addresses)
  if was is null or old_mail is null or old_mail not like '%@players.clabyosh-pinochle.app' then
    raise exception 'This account can’t change its name here.';
  end if;
  if mail is distinct from p_email or length(split_part(mail, '@', 1)) > 64 then
    raise exception 'That name won’t work for signing in. Try plain letters and numbers.';
  end if;
  if exists (select 1 from pinochle_players where lower(name) = lower(n) and id <> me)
    or exists (select 1 from auth.users where email = mail and id <> me) then
    raise exception 'That name is taken. Pick another one.';
  end if;

  begin
    update pinochle_players set name = n where id = me;
    if mail <> old_mail then
      update auth.users set email = mail, updated_at = now(),
        raw_user_meta_data = case when raw_user_meta_data ? 'email' then jsonb_set(raw_user_meta_data, '{email}', to_jsonb(mail)) else raw_user_meta_data end
        where id = me;
      update auth.identities set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(mail)), updated_at = now()
        where user_id = me and provider = 'email';
    end if;
  exception when unique_violation then raise exception 'That name is taken. Pick another one.';
  end;

  -- Finished games remember the name each player had: show the new one there too (games keep 16 letters of a name).
  -- jg_medal_trigger() in medals.sql skips updates that only change a name.
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.columns i on i.table_schema = c.table_schema and i.table_name = c.table_name and i.column_name = 'player_id'
    where c.table_schema = 'public' and c.column_name = 'name' and c.table_name like '%\_game\_players'
  loop
    execute format('update public.%I set name = $1 where player_id = $2 and name <> $1', t) using left(n, 16), me;
  end loop;
  -- ⏸️ paused games list everyone's name
  if to_regclass('public.jg_paused_games') is not null then
    update jg_paused_games g set names = (
      select coalesce(jsonb_agg(case when x #>> '{}' in (was, left(was, 16)) then to_jsonb(left(n, 16)) else x end order by k), '[]'::jsonb)
      from jsonb_array_elements(g.names) with ordinality e(x, k))
    where me = any (g.players);
  end if;

  select jsonb_build_object('id', id, 'name', name, 'avatar', avatar) into res from pinochle_players where id = me;
  return res;
end $$;
revoke all on function public.jg_change_name(text, text) from public, anon;
grant execute on function public.jg_change_name(text, text) to authenticated;
