-- James Games: ⚠️ problems the site noticed by itself (a crash, a room that wouldn't open), shown to the site owner(s)
-- in the 📬 Inbox with a 📋 Copy button. Sent by pinochle/js/errlog.js.
--
-- Run usage.sql first (it makes jg_owners), then this whole file once in Supabase (SQL Editor → New query → paste →
-- Run). It is safe to run again.
--
-- The same problem in the same game is one row with a count, however often it happens. No names, no chat and nothing
-- typed in the games: the message, where in the code it was, the kind of device, and the last few steps ("joined ABCDE").

create table if not exists public.jg_errors (
  id bigserial primary key,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  times int not null default 1,
  devices text[] not null default '{}',                      -- made-up device numbers (at most 50), to count how many
  kind text not null check (kind in ('crash', 'room')),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  message text not null check (char_length(message) between 1 and 500),
  detail jsonb not null default '{}'::jsonb,                 -- from the latest time: where in the code, device, steps
  status text not null default 'new' check (status in ('new', 'done')),
  key text not null unique
);
create index if not exists jg_errors_last on public.jg_errors (last_at desc);
alter table public.jg_errors enable row level security;      -- no policies: only the functions below
revoke all on public.jg_errors from anon, authenticated;

create or replace function public.jg_error_send(p_kind text, p_game text, p_message text, p_device text, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare msg text := left(btrim(coalesce(p_message, '')), 500); k text; d jsonb;
begin
  if p_kind not in ('crash', 'room') or coalesce(p_game, '') !~ '^[a-z0-9-]{1,32}$' or msg = '' or coalesce(p_device, '') !~ '^[a-z0-9]{8,32}$' then return; end if;
  d := case when jsonb_typeof(p_detail) = 'object' and length(p_detail::text) <= 6000 then p_detail else '{}'::jsonb end;
  -- numbers and room codes differ from time to time: they don't make it a new problem
  k := md5(p_kind || '|' || p_game || '|' || regexp_replace(regexp_replace(msg, '\m[A-Z0-9]{5}\M', '#', 'g'), '[0-9]+', '#', 'g')
       || '|' || regexp_replace(left(coalesce(d ->> 'at', ''), 200), '\?.*?(?=:|$)', ''));
  -- no flooding: at most 40 new problems an hour from everyone together, and 400 kept
  if not exists (select 1 from jg_errors where key = k) and (select count(*) from jg_errors where first_at > now() - interval '1 hour') >= 40 then return; end if;
  insert into jg_errors as e (kind, game, message, detail, devices, key) values (p_kind, p_game, msg, d, array[p_device], k)
  on conflict (key) do update set times = e.times + 1, last_at = now(), detail = excluded.detail, message = excluded.message,
    devices = case when p_device = any(e.devices) or cardinality(e.devices) >= 50 then e.devices else e.devices || p_device end,
    status = 'new';   -- it came back after being marked done
  delete from jg_errors where id in (select id from jg_errors order by last_at desc offset 400);
end $$;
grant execute on function public.jg_error_send(text, text, text, text, jsonb) to anon, authenticated;

-- Everything noticed, newest first, for owners only.
create or replace function public.jg_error_list()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select id, first_at, last_at, times, cardinality(devices) as devices, kind, game, message, detail, status
    from jg_errors order by last_at desc limit 200) x), '[]'::jsonb);
end $$;
revoke all on function public.jg_error_list() from public, anon;
grant execute on function public.jg_error_list() to authenticated;

-- Owners mark a problem 'new' or 'done', or 'delete' it. p_id null: every one that's still new.
create or replace function public.jg_error_update(p_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_status = 'delete' then delete from jg_errors where id = p_id; return; end if;
  if p_status not in ('new', 'done') then raise exception 'bad_status'; end if;
  update jg_errors set status = p_status where id = p_id or (p_id is null and status = 'new');
end $$;
revoke all on function public.jg_error_update(bigint, text) from public, anon;
grant execute on function public.jg_error_update(bigint, text) to authenticated;
