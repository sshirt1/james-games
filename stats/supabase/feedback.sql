-- James Games: 💬 Feedback (bug reports, game ideas and other notes) sent from the home page,
-- read by the site owner(s) in the 📬 Inbox (inbox/, a button on the home page only owners see).
--
-- Run usage.sql first (it makes the jg_owners table and jg_make_owner), then run this whole file once
-- in Supabase (SQL Editor → New query → paste → Run). It is safe to run again.
--
-- Anyone can send feedback (signed in or not). Nobody can read it except owners.

create table if not exists public.jg_feedback (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('bug', 'idea', 'other')),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),         -- a game's folder, or 'site' for the whole site
  message text not null check (char_length(message) between 1 and 2000),
  from_name text check (char_length(from_name) <= 40),             -- what they typed, or their account name
  player_id uuid references public.pinochle_players (id) on delete set null,
  device text check (device ~ '^[a-z0-9]{8,32}$'),
  info jsonb not null default '{}'::jsonb,                         -- screen size, browser, app version (helps fix bugs)
  status text not null default 'new' check (status in ('new', 'doing', 'done')),
  note text check (char_length(note) <= 2000)                      -- the owner's own note
);
create index if not exists jg_feedback_at on public.jg_feedback (at desc);
-- added later (safe to run again): when the 🔔 alert for this item went to the owners (jg-push, action 'feedback')
alter table public.jg_feedback add column if not exists pushed_at timestamptz;
-- each owner can switch the 🔔 new-feedback alerts on or off (in the Inbox)
alter table public.jg_owners add column if not exists feedback_alerts boolean not null default true;
alter table public.jg_feedback enable row level security;   -- no policies: only the functions below touch it

-- Called by the home page's 💬 Feedback button. Returns the new item's number, which the page passes to
-- jg-push (action 'feedback') so the owners get a 🔔 alert.
create or replace function public.jg_send_feedback(p_kind text, p_game text, p_message text,
  p_name text default null, p_device text default null, p_info jsonb default '{}'::jsonb)
returns text
language plpgsql security definer set search_path = public as $$
declare msg text := btrim(coalesce(p_message, '')); new_id bigint;
begin
  if p_kind not in ('bug', 'idea', 'other') or coalesce(p_game, '') !~ '^[a-z0-9-]{1,32}$' then raise exception 'bad_feedback'; end if;
  if msg = '' then raise exception 'empty_feedback'; end if;
  if p_device is not null and p_device !~ '^[a-z0-9]{8,32}$' then p_device := null; end if;
  -- no flooding: at most 10 a day from one device, and 30 a minute from everyone together
  if (p_device is not null and (select count(*) from jg_feedback where device = p_device and at > now() - interval '1 day') >= 10)
     or (select count(*) from jg_feedback where at > now() - interval '1 minute') >= 30 then
    raise exception 'too_much_feedback';
  end if;
  insert into jg_feedback (kind, game, message, from_name, player_id, device, info)
  values (p_kind, p_game, left(msg, 2000), nullif(left(btrim(coalesce(p_name, '')), 40), ''),
          (select id from pinochle_players where id = auth.uid()), p_device,
          case when jsonb_typeof(p_info) = 'object' and length(p_info::text) <= 2000 then p_info else '{}'::jsonb end)
  returning id into new_id;
  return new_id::text;
end $$;
grant execute on function public.jg_send_feedback(text, text, text, text, text, jsonb) to anon, authenticated;

-- Everything sent, newest first, for owners only.
create or replace function public.jg_feedback_list()
returns setof public.jg_feedback
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return query select * from jg_feedback order by at desc limit 500;
end $$;
revoke all on function public.jg_feedback_list() from public, anon;
grant execute on function public.jg_feedback_list() to authenticated;

-- Owners mark an item new / doing / done, add a note, or delete it (p_status 'delete').
create or replace function public.jg_feedback_update(p_id bigint, p_status text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_status = 'delete' then delete from jg_feedback where id = p_id; return; end if;
  update jg_feedback set status = coalesce(p_status, status), note = coalesce(p_note, note) where id = p_id;
end $$;
revoke all on function public.jg_feedback_update(bigint, text, text) from public, anon;
grant execute on function public.jg_feedback_update(bigint, text, text) to authenticated;

-- 🔔 New-feedback alerts for the signed-in owner: p_on true / false switches them, null just reads. Owners only.
create or replace function public.jg_feedback_alerts(p_on boolean default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v boolean;
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_on is not null then update jg_owners set feedback_alerts = p_on where player_id = auth.uid(); end if;
  select feedback_alerts into v from jg_owners where player_id = auth.uid();
  return v;
end $$;
revoke all on function public.jg_feedback_alerts(boolean) from public, anon;
grant execute on function public.jg_feedback_alerts(boolean) to authenticated;

-- How many new items are waiting (for the 📬 Inbox badge on the home page).
create or replace function public.jg_feedback_new_count()
returns int
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from jg_owners where player_id = auth.uid())
    then (select count(*)::int from jg_feedback where status = 'new') else 0 end;
$$;
grant execute on function public.jg_feedback_new_count() to anon, authenticated;

-- The notification sender (supabase/functions/jg-push, action 'feedback') reads the new item, marks it alerted,
-- and finds the owners who want alerts (and their names), with the service key.
grant select, update on public.jg_feedback to service_role;
grant select on public.jg_owners to service_role;
grant select on public.pinochle_players to service_role;
