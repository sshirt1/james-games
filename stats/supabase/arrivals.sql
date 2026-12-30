-- James Games: 🧭 how people arrive at the site, for the owner's 📈 Usage page (stats/usage.html, "How people arrived").
-- Needs stats/supabase/usage.sql first (jg_owners, jg_usage). Safe to run again.
--
-- Every page sends one jg_arrive() per browser tab, and only when the visit came from outside the site
-- (pinochle/js/usage.js with pinochle/js/arrive.js). What is kept: the made-up device number, the time, the kind of
-- site it came from (a short name like 'google' or 'homescreen', or another site's bare domain, never its address),
-- a ?utm_source / ?ref word, what kind of James Games link it was ('room', 'game', 'challenge', 'quiz', 'night', 'group', 'share'
-- or 'none', never the code itself), the page it opened, whether the device was new, and when that device next
-- started or joined a game (within a day). No names, accounts, IP addresses or full addresses.

create table if not exists public.jg_arrivals (
  id bigserial primary key,
  at timestamptz not null default now(),
  device text not null check (device ~ '^[a-z0-9]{8,32}$'),
  source text not null check (source ~ '^[a-z0-9._-]{1,60}$'),
  tag text check (tag is null or tag ~ '^[a-z0-9._-]{1,30}$'),
  link text not null default 'none' check (link in ('none', 'room', 'game', 'challenge', 'quiz', 'night', 'group', 'share')),
  page text not null check (page ~ '^[a-z0-9-]{1,32}$'),
  fresh boolean not null default false,   -- the device's first visit
  played_at timestamptz                   -- it started or joined a game within a day of arriving
);
-- 🔗 challenge links came later: let the table take them too
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.jg_arrivals'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%link%' and pg_get_constraintdef(oid) not like '%challenge%';
  if c is not null then
    execute format('alter table public.jg_arrivals drop constraint %I', c);
    alter table public.jg_arrivals add constraint jg_arrivals_link_check check (link in ('none', 'room', 'game', 'challenge', 'quiz', 'night', 'group', 'share'));
  end if;
end $$;
create index if not exists jg_arrivals_at on public.jg_arrivals (at);
create index if not exists jg_arrivals_device on public.jg_arrivals (device, at);
alter table public.jg_arrivals enable row level security;   -- no policies: only the functions below read or write it
revoke all on public.jg_arrivals from public, anon, authenticated;
revoke all on sequence public.jg_arrivals_id_seq from public, anon, authenticated;

-- Called once per tab by every page that was reached from outside the site.
create or replace function public.jg_arrive(p_device text, p_source text, p_tag text default null, p_link text default 'none',
                                            p_page text default 'home', p_new boolean default false, p_tz text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s text := lower(p_source);
  t text := case when lower(p_tag) ~ '^[a-z0-9._-]{1,30}$' then lower(p_tag) end;
  l text := case when p_link in ('room', 'game', 'challenge', 'quiz', 'night', 'group', 'share') then p_link else 'none' end;
begin
  if p_device !~ '^[a-z0-9]{8,32}$' or s !~ '^[a-z0-9._-]{1,60}$' or p_page !~ '^[a-z0-9-]{1,32}$' then return; end if;   -- quietly ignore anything odd
  -- a device clock set to UTC is a test browser on a server (as in jg_log)
  if p_tz ~* '^(utc|gmt|etc/|universal|zulu)' then return; end if;
  -- the same way in again within 30 minutes (a reload in a new tab, the Home Screen app reopened) counts once
  if exists (select 1 from jg_arrivals where device = p_device and source = s and link = l and at > now() - interval '30 minutes') then return; end if;
  insert into jg_arrivals (device, source, tag, link, page, fresh) values (p_device, s, t, l, p_page, coalesce(p_new, false));
end $$;
revoke all on function public.jg_arrive(text, text, text, text, text, boolean, text) from public;
grant execute on function public.jg_arrive(text, text, text, text, text, boolean, text) to anon, authenticated;

-- When a device starts or joins a game, its arrivals of the last day "went on to play". Kept on the arrival itself, so
-- jg_usage_tidy() deleting old jg_usage rows never changes these numbers.
create or replace function public.jg_arrivals_played()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update jg_arrivals set played_at = new.at
   where device = new.device and played_at is null and at <= new.at + interval '1 minute' and at > new.at - interval '1 day';
  return null;
end $$;
revoke all on function public.jg_arrivals_played() from public, anon, authenticated;
drop trigger if exists jg_arrivals_played on public.jg_usage;
create trigger jg_arrivals_played after insert on public.jg_usage
  for each row when (new.kind in ('start', 'join')) execute function public.jg_arrivals_played();

-- The Usage page's "How people arrived", for owners only: Today, 7 days, 30 days and All time, in the viewer's time zone.
-- Each list counts devices (a device that came two ways counts in both). played = of those devices, how many started or
-- joined a game within a day of arriving that way. Always the whole site (the page's game type filter doesn't apply).
create or replace function public.jg_usage_arrivals(p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  vtz text := case when exists (select 1 from pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
  today timestamptz := date_trunc('day', now() at time zone vtz) at time zone vtz;
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return jsonb_build_object('since', (select min(at) from jg_arrivals), 'periods', (select jsonb_object_agg(k, (
    with r as (select * from jg_arrivals where t0 is null or at >= t0),
    lists as (
      select 'sources' as what, source as key, count(distinct device) as devices, count(distinct device) filter (where fresh) as new,
             count(distinct device) filter (where played_at is not null) as played from r group by source
      union all select 'links', link, count(distinct device), count(distinct device) filter (where fresh),
             count(distinct device) filter (where played_at is not null) from r where link <> 'none' group by link
      union all select 'tags', tag, count(distinct device), count(distinct device) filter (where fresh),
             count(distinct device) filter (where played_at is not null) from r where tag is not null group by tag
      union all select 'pages', page, count(distinct device), count(distinct device) filter (where fresh),
             count(distinct device) filter (where played_at is not null) from r group by page)
    select jsonb_build_object(
      'devices', (select count(distinct device) from r),
      'new', (select count(distinct device) from r where fresh),
      'played', (select count(distinct device) from r where played_at is not null),
      'newPlayed', (select count(distinct device) from r where fresh and played_at is not null)) ||
      coalesce((select jsonb_object_agg(what, rows) from (
        select what, jsonb_agg(jsonb_build_object('key', key, 'devices', devices, 'new', new, 'played', played) order by devices desc, key) as rows
        from lists group by what) x), '{}'::jsonb)))
    from (values ('today', today), ('week', today - interval '6 days'), ('month', today - interval '29 days'), ('all', null::timestamptz)) v(k, t0)));
end $$;
revoke all on function public.jg_usage_arrivals(text) from public, anon;
grant execute on function public.jg_usage_arrivals(text) to authenticated;

notify pgrst, 'reload schema';
