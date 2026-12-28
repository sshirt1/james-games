-- James Games: 🎟️ holding some of the 200 live connections (live.sql) for the owner's own games.
--
-- Before a page opens a live connection for a room it asks jg_spot() (pinochle/js/live.js takeSpot()). Everyone gets a
-- spot unless the only ones left are held. Held spots are for priority rooms: any room an owner (jg_owners) hosts or
-- joins, and an owner's 📅 game nights, for everyone with the code (no account needed).
--   - a few are always held (jg_spot_settings.always), so the owner can get in on a full site;
--   - more can be held for a while: now, on a schedule, or for a game night (the 📈 Usage page and night/).
-- A hold never puts anyone out, and a page that already had a spot (same page, or a reload or the next page in the same
-- tab) keeps it. This is good manners, not a lock: if the question can't be answered the page just connects.
--
-- Needs usage.sql, live.sql and game_nights.sql. Safe to run again.
-- After moving to a bigger plan: update jg_spot_settings set total = 500; (and see live.sql)

create table if not exists public.jg_spot_settings (
  one boolean primary key default true check (one),
  total int not null default 200 check (total > 0),
  always int not null default 5 check (always between 0 and 50)
);
insert into public.jg_spot_settings default values on conflict do nothing;

create table if not exists public.jg_spot_holds (
  id uuid primary key default gen_random_uuid(),
  n int not null check (n between 1 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  night_id uuid unique references public.jg_game_nights (id) on delete cascade,
  check (ends_at > starts_at)
);
-- Rooms an owner is in. A code stays a priority one for 8 hours after an owner last went in.
create table if not exists public.jg_spot_rooms (code text primary key, until timestamptz not null);
alter table public.jg_live_now add column if not exists priority boolean not null default false;

alter table public.jg_spot_settings enable row level security;   -- no policies: only the functions below
alter table public.jg_spot_holds enable row level security;
alter table public.jg_spot_rooms enable row level security;
revoke all on public.jg_spot_settings, public.jg_spot_holds, public.jg_spot_rooms from anon, authenticated;

-- How many spots are held right now. Holds that overlap don't add up: the biggest counts.
create or replace function public.jg_spots_held() returns int language sql stable security definer set search_path = '' as $$
  select greatest((select always from public.jg_spot_settings),
    coalesce((select max(n) from public.jg_spot_holds where now() >= starts_at and now() < ends_at), 0));
$$;
revoke all on function public.jg_spots_held() from public, anon, authenticated;

-- May this page open a live connection? p_code: the room ('' when there isn't one). p_page: the page's random number
-- (live.js). p_before: the number of the page this tab had before. Returns true or false; true also counts the page at once.
create or replace function public.jg_spot(p_code text, p_page text, p_before text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c text := upper(coalesce(p_code, '')); pri boolean := false; had boolean := false; pub int; every int; total int;
begin
  if coalesce(p_page, '') !~ '^[a-z0-9]{10,24}$' then return true; end if;
  if c !~ '^[A-Z0-9]{5}$' then c := ''; end if;
  perform pg_advisory_xact_lock(20011);   -- one at a time, so two pages can't both take the last spot
  if exists (select 1 from public.jg_owners where player_id = auth.uid()) then
    pri := true;
    if c <> '' then
      insert into public.jg_spot_rooms as r (code, until) values (c, now() + interval '8 hours') on conflict (code) do update set until = excluded.until;
      delete from public.jg_spot_rooms where until < now();
    end if;
  elsif c <> '' then
    pri := exists (select 1 from public.jg_spot_rooms where code = c and until > now())
      or exists (select 1 from public.jg_game_nights g join public.jg_owners o on o.player_id = g.host
        where c in (g.code, g.room) and not g.cancelled and now() between g.starts_at - interval '2 hours' and g.starts_at + interval '6 hours');
  end if;
  -- it had a spot a moment ago: a reload, a locked phone, the vote page sending everyone on to the game
  had := exists (select 1 from public.jg_live_now where page in (p_page, p_before) and seen > now() - interval '10 minutes');
  if p_before <> p_page then delete from public.jg_live_now where page = p_before; end if;
  if not pri and not had then
    select s.total into total from public.jg_spot_settings s;
    select count(*) filter (where not priority), count(*) into pub, every from public.jg_live_now where seen > now() - interval '130 seconds';
    if pub >= total - public.jg_spots_held() or every >= total then return false; end if;
  end if;
  insert into public.jg_live_now as l (page, priority) values (p_page, pri) on conflict (page) do update set seen = now(), priority = l.priority or excluded.priority;
  perform public.jg_live_ping(p_page);   -- the hour's record and the alerts
  return true;
end $$;
revoke all on function public.jg_spot(text, text, text) from public;
grant execute on function public.jg_spot(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- for owners only
create or replace function public.jg_spots_info() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  delete from public.jg_spot_holds where ends_at < now();
  return jsonb_build_object('total', (select total from public.jg_spot_settings), 'always', (select always from public.jg_spot_settings),
    'held', public.jg_spots_held(),
    'priority', (select count(*) from public.jg_live_now where priority and seen > now() - interval '130 seconds'),
    'holds', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'n', h.n, 'from', h.starts_at, 'to', h.ends_at, 'on', now() >= h.starts_at,
        'night', h.night_id, 'label', g.label) order by h.starts_at)
      from public.jg_spot_holds h left join public.jg_game_nights g on g.id = h.night_id), '[]'::jsonb));
end $$;

-- Hold p_n spots from p_from (null: now) to p_to.
create or replace function public.jg_spots_hold(p_n int, p_from timestamptz, p_to timestamptz) returns void language plpgsql security definer set search_path = '' as $$
declare f timestamptz := greatest(coalesce(p_from, now()), now());
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_n is null or p_n not between 1 and 100 then raise exception 'Pick 1 to 100 spots.'; end if;
  if p_to is null or p_to <= f then raise exception 'The end has to be after the start.'; end if;
  if p_to > f + interval '12 hours' then raise exception 'A hold can last 12 hours at most.'; end if;
  if f > now() + interval '180 days' then raise exception 'Pick a time in the next 6 months.'; end if;
  if (select count(*) from public.jg_spot_holds where ends_at > now()) >= 30 then raise exception 'There are already 30 holds. Cancel one first.'; end if;
  insert into public.jg_spot_holds (n, starts_at, ends_at) values (p_n, f, p_to);
end $$;

-- One more hour for a hold, or (p_end) stop it now.
create or replace function public.jg_spots_change(p_id uuid, p_end boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_end then delete from public.jg_spot_holds where id = p_id; return; end if;
  if exists (select 1 from public.jg_spot_holds where id = p_id and ends_at + interval '1 hour' > greatest(starts_at, now()) + interval '12 hours') then
    raise exception 'A hold can last 12 hours at most.';
  end if;
  update public.jg_spot_holds set ends_at = ends_at + interval '1 hour' where id = p_id and ends_at > now();
  if not found then raise exception 'That hold is over. Start a new one.'; end if;
end $$;

-- More spots for a hold that's on or coming up (100 at most).
create or replace function public.jg_spots_add(p_id uuid, p_n int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_n is null or p_n not between 1 and 100 then raise exception 'Pick 1 to 100 spots.'; end if;
  update public.jg_spot_holds set n = least(100, n + p_n) where id = p_id and ends_at > now();
  if not found then raise exception 'That hold is over. Start a new one.'; end if;
end $$;

create or replace function public.jg_spots_always(p_n int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  if p_n is null or p_n not between 0 and 50 then raise exception 'Pick 0 to 50.'; end if;
  update public.jg_spot_settings set always = p_n where one;
end $$;

-- 📅 Hold spots for one of the owner's own game nights, from 1 hour before to 3 hours after it starts. 0: don't.
create or replace function public.jg_spots_night(p_night uuid, p_n int) returns void language plpgsql security definer set search_path = '' as $$
declare s timestamptz;
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  select starts_at into s from public.jg_game_nights where id = p_night and host = auth.uid() and not cancelled;
  if s is null then raise exception 'That game night wasn’t found.'; end if;
  if coalesce(p_n, 0) = 0 then delete from public.jg_spot_holds where night_id = p_night; return; end if;
  if p_n not between 1 and 100 then raise exception 'Pick 1 to 100 spots.'; end if;
  insert into public.jg_spot_holds as h (n, starts_at, ends_at, night_id) values (p_n, s - interval '1 hour', s + interval '3 hours', p_night)
    on conflict (night_id) do update set n = excluded.n;
end $$;
-- The hold moves with its game night, and goes when that's cancelled.
create or replace function public.jg_spots_night_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cancelled then delete from public.jg_spot_holds where night_id = new.id;
  elsif new.starts_at <> old.starts_at then
    update public.jg_spot_holds set starts_at = new.starts_at - interval '1 hour', ends_at = new.starts_at + interval '3 hours' where night_id = new.id;
  end if;
  return null;
end $$;
revoke all on function public.jg_spots_night_changed() from public, anon, authenticated;
drop trigger if exists jg_spots_night_changed on public.jg_game_nights;
create trigger jg_spots_night_changed after update of starts_at, cancelled on public.jg_game_nights for each row execute function public.jg_spots_night_changed();

revoke all on function public.jg_spots_info(), public.jg_spots_hold(int, timestamptz, timestamptz), public.jg_spots_change(uuid, boolean), public.jg_spots_add(uuid, int),
  public.jg_spots_always(int), public.jg_spots_night(uuid, int) from public, anon;
grant execute on function public.jg_spots_info(), public.jg_spots_hold(int, timestamptz, timestamptz), public.jg_spots_change(uuid, boolean), public.jg_spots_add(uuid, int),
  public.jg_spots_always(int), public.jg_spots_night(uuid, int) to authenticated;
