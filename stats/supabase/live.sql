-- James Games: 🟢 how many devices are connected live at the same moment, for the owner's 📈 Usage page (stats/usage.html).
-- Supabase's free plan allows 200 at once for the whole project. A page that holds a live connection (pinochle/js/live.js)
-- checks in once a minute with a random number made for that page: no names, accounts or device numbers.
-- Passing 100 or 160 (50% and 80%) puts a note in the 📬 Inbox and sends the owners its usual 🔔 alert, at most once a day for each.
--
-- Needs usage.sql, feedback.sql and game_nights_cron.sql (for pg_net). Safe to run again.
-- After moving to a bigger plan: update LIMIT in stats/usage.html, and the levels: delete from jg_live_levels; insert into jg_live_levels (level) values (250), (400);
-- and update jg_spot_settings set total = 500; (spots.sql)
create table if not exists public.jg_live_now (page text primary key, seen timestamptz not null default now());
create table if not exists public.jg_live_hours (hour timestamptz primary key, n int not null, at timestamptz not null);   -- the most in each hour
create table if not exists public.jg_live_levels (level int primary key, told_at timestamptz);
insert into public.jg_live_levels (level) select v from (values (100), (160)) x(v) where not exists (select 1 from public.jg_live_levels);
create table if not exists public.jg_live_games (day date, game text, n int not null, primary key (day, game));   -- the most at once in each game
alter table public.jg_live_games enable row level security;
revoke all on public.jg_live_games from anon, authenticated;
alter table public.jg_live_now enable row level security;   -- no policies: only the functions below
alter table public.jg_live_hours enable row level security;
alter table public.jg_live_levels enable row level security;
revoke all on public.jg_live_now, public.jg_live_hours, public.jg_live_levels from anon, authenticated;

-- p_game: the game's folder, so the Usage page can show the most at once in each game (jg_live_games, limits.sql).
alter table public.jg_live_now add column if not exists game text;
drop function if exists public.jg_live_ping(text);   -- the old version without p_game
create or replace function public.jg_live_ping(p_page text, p_game text default null) returns void language plpgsql security definer set search_path = '' as $$
declare c int; top int; fid bigint; g text := case when p_game ~ '^[a-z0-9-]{1,32}$' then p_game end;
begin
  if coalesce(p_page, '') !~ '^[a-z0-9]{10,24}$' then return; end if;
  insert into public.jg_live_now as l (page, game) values (p_page, g) on conflict (page) do update set seen = now(), game = coalesce(excluded.game, l.game);
  if g is not null then
    insert into public.jg_live_games as x (day, game, n) select (now() at time zone 'UTC')::date, g, count(*) from public.jg_live_now where game = g and seen > now() - interval '130 seconds'
      on conflict (day, game) do update set n = excluded.n where x.n < excluded.n;
  end if;
  if random() < 0.05 then delete from public.jg_live_now where seen < now() - interval '10 minutes'; end if;
  select count(*) into c from public.jg_live_now where seen > now() - interval '130 seconds';
  insert into public.jg_live_hours as h (hour, n, at) values (date_trunc('hour', now()), c, now())
    on conflict (hour) do update set n = excluded.n, at = excluded.at where h.n < excluded.n;
  if random() < 0.001 then   -- 13 months, but always keep the record
    delete from public.jg_live_hours where hour < now() - interval '400 days' and n < (select max(n) from public.jg_live_hours);
  end if;
  if c < (select min(level) from public.jg_live_levels) then return; end if;
  with told as (update public.jg_live_levels set told_at = now() where level <= c and (told_at is null or told_at < now() - interval '1 day') returning level)
    select max(level) into top from told;
  if top is null or top < (select max(level) from public.jg_live_levels where level <= c) then return; end if;
  begin   -- an alert that fails never bothers the player
    insert into public.jg_feedback (kind, game, message, from_name)
      values ('other', 'site', c || ' devices are connected live right now. The free plan stops at 200. Details are on the Usage page.', 'Usage alert') returning id into fid;
    perform net.http_post(url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push', headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object('action', 'feedback', 'id', fid));
  exception when others then null; end;
end $$;
revoke all on function public.jg_live_ping(text, text) from public;
grant execute on function public.jg_live_ping(text, text) to anon, authenticated;

-- For owners only. p_tz: the owner's time zone, so "today" is their day.
create or replace function public.jg_live_summary(p_tz text default 'UTC') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare today timestamptz;
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  begin today := date_trunc('day', now() at time zone p_tz) at time zone p_tz; exception when others then today := date_trunc('day', now()); end;
  return jsonb_build_object(
    'since', (select min(at) from public.jg_live_hours),
    'now', (select count(*) from public.jg_live_now where seen > now() - interval '130 seconds'),
    'today', (select coalesce(max(n), 0) from public.jg_live_hours where hour >= today),
    'month', (select jsonb_build_object('n', n, 'at', at) from public.jg_live_hours where hour > now() - interval '30 days' order by n desc, at desc limit 1),
    'ever', (select jsonb_build_object('n', n, 'at', at) from public.jg_live_hours order by n desc, at desc limit 1));
end $$;
revoke all on function public.jg_live_summary(text) from public, anon;
grant execute on function public.jg_live_summary(text) to authenticated;
