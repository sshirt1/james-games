-- James Games: 🚦 the free plan's limits, how close the site is to each and what each game adds, for the owner's
-- 📈 Usage page (stats/usage.html, Limits tab). Passing 50% or 80% of one puts a note in the 📬 Inbox with its 🔔 alert.
--
-- Needs usage.sql, live.sql, messages.sql, feedback.sql and game_nights_cron.sql (pg_net, pg_cron). Safe to run again.
-- After moving to a bigger plan: update jg_limit_defs set lim = … where key = …; (and see live.sql, spots.sql)
-- Other projects of the owner share this database. Their names live only in jg_limit_projects, never in this repo:
--   insert into jg_limit_projects (kind, pattern, label) values ('table', '^schema\.', 'Name'), ('files', '^bucket$', 'Name'), ('function', '^name$', 'Name');

create table if not exists public.jg_limit_defs (key text primary key, lim numeric not null check (lim > 0), told int not null default 0, told_at timestamptz);
insert into public.jg_limit_defs (key, lim) values
  ('live', 200), ('second', 100), ('messages', 2000000), ('database', 500 * 1048576::numeric), ('files', 1073741824),
  ('sent', 5 * 1073741824::numeric), ('people', 50000), ('functions', 500000) on conflict do nothing;
create table if not exists public.jg_limit_days (day date, key text, used numeric not null, primary key (day, key));   -- one number a day, to see growth
create table if not exists public.jg_limit_projects (kind text not null check (kind in ('table', 'files', 'function')), pattern text not null, label text not null, primary key (kind, pattern));
create table if not exists public.jg_live_games (day date, game text, n int not null, primary key (day, game));          -- the most devices at once in each game
create table if not exists public.jg_data_days (day date, game text, b bigint not null, primary key (day, game));       -- about how much data went out
create table if not exists public.jg_call_days (day date primary key, n int not null);   -- 🔔 alerts set off by people playing (meter.js countCall)
alter table public.jg_limit_defs enable row level security;   -- no policies: only the functions below
alter table public.jg_limit_days enable row level security;
alter table public.jg_limit_projects enable row level security;
alter table public.jg_live_games enable row level security;
alter table public.jg_data_days enable row level security;
alter table public.jg_call_days enable row level security;
revoke all on public.jg_limit_defs, public.jg_limit_days, public.jg_limit_projects, public.jg_live_games, public.jg_data_days, public.jg_call_days from anon, authenticated;

-- One call to a background helper from a page.
create or replace function public.jg_call_add() returns void language sql security definer set search_path = '' as $$
  insert into public.jg_call_days as x (day, n) values ((now() at time zone 'UTC')::date, 1) on conflict (day) do update set n = x.n + 1;
$$;
revoke all on function public.jg_call_add() from public;
grant execute on function public.jg_call_add() to anon, authenticated;

-- Calls to the background helpers in a month, at today's pace: the timers' last day (a timer that found nothing to do says
-- '0 rows' and made no call), and the pages' last 30 days (or as many as have been counted).
create or replace function public.jg_limits_calls() returns table (k text, n numeric) language sql stable security definer set search_path = '' as $$
  select coalesce((select 'p:' || label from public.jg_limit_projects where kind = 'function' and substring(j.command from '/functions/v1/([a-z0-9_-]+)') ~ pattern limit 1), 's:James Games timers'), (count(*) * 30)::numeric
    from cron.job_run_details j where j.start_time > now() - interval '1 day' and j.command ~ '/functions/v1/' and j.return_message is distinct from '0 rows' group by 1
  union all select 's:Alerts from people playing', round(sum(n) * 30.0 / least(30, (now() at time zone 'UTC')::date - min(day) + 1)) from public.jg_call_days
    where day > (now() at time zone 'UTC')::date - 30 having sum(n) > 0;
$$;
revoke all on function public.jg_limits_calls() from public, anon, authenticated;

-- How much of each limit is used. Months are the last 30 days.
create or replace function public.jg_limits_used() returns table (key text, used numeric) language sql stable security definer set search_path = '' as $$
  select 'live', coalesce((select max(n) from public.jg_live_hours where hour > now() - interval '30 days'), 0)::numeric
  union all select 'second', coalesce((select round(max(s) / 60.0, 1) from (select sum(n) s from public.jg_message_minutes where at > now() - interval '30 days' group by at) x), 0)
  union all select 'messages', coalesce((select sum(n) from public.jg_message_days where day > (now() at time zone 'UTC')::date - 30), 0)
  union all select 'database', pg_catalog.pg_database_size(pg_catalog.current_database())::numeric
  union all select 'files', coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects), 0)
  union all select 'sent', coalesce((select sum(b) from public.jg_data_days where day > (now() at time zone 'UTC')::date - 30), 0)
  union all select 'people', (select count(distinct user_id) from auth.sessions where greatest(refreshed_at at time zone 'UTC', updated_at, created_at) > now() - interval '30 days')::numeric
  union all select 'functions', coalesce((select sum(n) from public.jg_limits_calls()), 0);
$$;
revoke all on function public.jg_limits_used() from public, anon, authenticated;

-- Every hour: keeps today's numbers, and tells the owner the first time a limit passes 50% and 80%. It can tell again
-- after the number has dropped well below. People connected at once has its own alerts, right away (live.sql).
create or replace function public.jg_limits_check() returns int language plpgsql security definer set search_path = '' as $$
declare r record; lvl int; pc numeric; fid bigint; sent int := 0; nm text;
begin
  for r in select u.key, u.used, d.lim, d.told from public.jg_limits_used() u join public.jg_limit_defs d on d.key = u.key loop
    insert into public.jg_limit_days as x (day, key, used) values ((now() at time zone 'UTC')::date, r.key, r.used) on conflict (day, key) do update set used = excluded.used;
    if r.key = 'live' then continue; end if;
    pc := 100 * r.used / r.lim; lvl := case when pc >= 80 then 80 when pc >= 50 then 50 else 0 end;
    if lvl > r.told then
      update public.jg_limit_defs set told = lvl, told_at = now() where key = r.key;
      nm := case r.key when 'second' then 'messages a second' when 'messages' then 'messages a month' when 'database' then 'the database' when 'files' then 'file storage'
        when 'sent' then 'data sent out' when 'people' then 'accounts signing in' else 'background helpers' end;
      begin
        insert into public.jg_feedback (kind, game, message, from_name)
          values ('other', 'site', (case when lvl = 80 then '🔴' else '🟡' end) || ' ' || round(pc) || '% of the limit for ' || nm || ' is used. The Usage page shows what adds the most.', 'Usage alert') returning id into fid;
        perform net.http_post(url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push', headers := '{"Content-Type": "application/json"}'::jsonb,
          body := jsonb_build_object('action', 'feedback', 'id', fid));
        sent := sent + 1;
      exception when others then null; end;
    elsif lvl < r.told and pc < r.told - 5 then
      update public.jg_limit_defs set told = lvl where key = r.key;
    end if;
  end loop;
  delete from public.jg_limit_days where day < current_date - 400;
  delete from public.jg_live_games where day < current_date - 400;
  delete from public.jg_data_days where day < current_date - 400;
  delete from public.jg_call_days where day < current_date - 400;
  return sent;
end $$;
revoke all on function public.jg_limits_check() from public, anon, authenticated;

-- For owners only: every limit, its days, and what each game (or other project) adds. 'by' keys: a game's folder;
-- 't:<table>' (the page finds its game); 'p:<label>' another project; 's:…' shared.
create or replace function public.jg_limits_page() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := (now() at time zone 'UTC')::date; m timestamptz := now() - interval '30 days';
begin
  if not exists (select 1 from public.jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return jsonb_build_object(
    'limits', (select jsonb_object_agg(u.key, jsonb_build_object('used', u.used, 'lim', l.lim)) from public.jg_limits_used() u join public.jg_limit_defs l on l.key = u.key),
    'days', (select coalesce(jsonb_object_agg(key, v), '{}') from (select key, jsonb_agg(jsonb_build_array(day, used) order by day) v from public.jg_limit_days where day > d - 90 group by key) x),
    'since', jsonb_build_object('live', (select min(day) from public.jg_live_games), 'sent', (select min(day) from public.jg_data_days), 'messages', (select min(day) from public.jg_message_days)),
    'secondAt', (select at from public.jg_message_minutes where at > m group by at order by sum(n) desc limit 1),
    'online', (select coalesce(jsonb_object_agg(game, c), '{}') from (select game, count(*) c from (
        select game, gid from public.jg_usage where gid is not null and kind in ('start', 'join') and at > greatest(m, (select min(at) from public.jg_message_minutes)) group by game, gid having count(distinct device) > 1) g group by game) x),
    'by', jsonb_build_object(
      'live', (select coalesce(jsonb_object_agg(game, n), '{}') from (select game, max(n) n from public.jg_live_games where day > d - 30 group by game) x),
      'second', (select coalesce(jsonb_object_agg(game, n), '{}') from (select game, round(max(n) / 60.0, 1) n from public.jg_message_minutes where at > m group by game) x),
      'messages', (select coalesce(jsonb_object_agg(game, n), '{}') from (select game, sum(n) n from public.jg_message_days where day > d - 30 group by game) x),
      'sent', (select coalesce(jsonb_object_agg(game, n), '{}') from (select game, sum(b) n from public.jg_data_days where day > d - 30 group by game) x),
      'files', (select coalesce(jsonb_object_agg(k, n), '{}') from (
        select coalesce((select 'p:' || label from public.jg_limit_projects where kind = 'files' and o.bucket_id ~ pattern limit 1), 's:Other files') k, sum((o.metadata ->> 'size')::bigint) n from storage.objects o group by 1) x),
      'people', (select coalesce(jsonb_object_agg(k, n), '{}') from (
        select case when exists (select 1 from public.pinochle_players p where p.id = s.user_id) then 's:James Games players' else 's:Other projects' end k, count(distinct s.user_id) n
        from auth.sessions s where greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) > m group by 1) x),
      'functions', (select coalesce(jsonb_object_agg(k, n), '{}') from public.jg_limits_calls()),
      'database', (with t as (
          select n.nspname s, c.relname t, pg_catalog.pg_total_relation_size(c.oid) b from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where c.relkind in ('r', 'm') and n.nspname <> 'pg_toast'),
        sv as (select game, sum(pg_catalog.pg_column_size(data))::numeric w from public.jg_small_saves group by game),
        ag as (select game, sum(pg_catalog.pg_column_size(state))::numeric w from public.jg_async_games group by game),
        k as (
          select coalesce((select 'p:' || label from public.jg_limit_projects where kind = 'table' and (t.s || '.' || t.t) ~ pattern limit 1),
            case when t.s = 'public' then 't:' || t.t when t.s = 'auth' then 's:Accounts and sign-ins' else 's:The database itself' end) k, t.b::numeric b
          from t where not (t.s = 'public' and (t.t = 'jg_small_saves' and exists (select 1 from sv) or t.t = 'jg_async_games' and exists (select 1 from ag)))
          union all select sv.game, (select b from t where s = 'public' and t.t = 'jg_small_saves') * sv.w / (select sum(w) from sv) from sv
          union all select ag.game, (select b from t where s = 'public' and t.t = 'jg_async_games') * ag.w / (select sum(w) from ag) from ag)
        select jsonb_object_agg(k, n) from (select k, round(sum(b)) n from k group by k) x)));
end $$;
revoke all on function public.jg_limits_page() from public, anon;
grant execute on function public.jg_limits_page() to authenticated;

do $$ begin perform cron.unschedule('jg-limits-check'); exception when others then null; end $$;
select cron.schedule('jg-limits-check', '23 * * * *', 'select public.jg_limits_check()');
