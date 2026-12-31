-- James Games: 🔔 which notifications each player wants (the notifications/ page). Choices are kept on the account, so
-- they work on every device; turning notifications on or off for one device is still jg_push_subscribe / unsubscribe
-- (async_games.sql). supabase/functions/jg-push asks jg_push_who() before every send, so a switched-off kind never buzzes.
-- Also two new kinds, sent by the same function (action 'extra_due', every 10 minutes from notify_prefs_cron.sql):
--   ⌛ gift_end: Bricks a friend sent are about to disappear (an hour left, still not collected), and
--   🧩 daily: today's puzzles are waiting, once a day at the hour the player picked, only if they haven't played them.
-- Test: stats/test/notify-prefs.test.mjs. Safe to run again.

create table if not exists public.jg_push_prefs (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,                        -- {kind: true|false}, only the switches the player changed
  hour int not null default 8 check (hour between 0 and 23),       -- 🧩 the daily reminder's hour, in the player's time zone
  tz text not null default 'America/Chicago',
  daily_sent date,                                                 -- the player's own day the last daily reminder went out
  updated_at timestamptz not null default now()
);
alter table public.jg_push_prefs enable row level security;   -- no policies: only the functions below and jg-push read it
revoke all on public.jg_push_prefs from anon, authenticated;
grant select, update on public.jg_push_prefs to service_role;

alter table public.jg_brick_gifts add column if not exists end_pushed_at timestamptz;   -- when the ⌛ "about to disappear" went
grant select, update on public.jg_brick_gifts to service_role;

-- Every kind and whether it's on for someone who never changed it. Keep in step with KINDS in notifications/index.html
-- (the test checks). An unknown kind counts as on, so a new kind in jg-push never goes quiet by mistake.
create or replace function public.jg_push_kinds() returns jsonb language sql immutable set search_path = '' as $$
  select '{"turn": true, "clock": true, "result": true, "daily": false, "gift": true, "gift_end": false, "friend": true,
           "invite": true, "group": true, "resume": true, "night": true, "night_soon": true, "trivia": true, "trivia_soon": true}'::jsonb
$$;
create or replace function public.jg_push_wants(p uuid, p_kind text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (x.prefs ->> p_kind)::boolean from public.jg_push_prefs x where x.player_id = p),
                  (public.jg_push_kinds() ->> p_kind)::boolean, true)
$$;

-- The signed-in player's switches (every kind, with the defaults filled in), the daily reminder's hour and time zone.
create or replace function public.jg_push_prefs_get() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('prefs', public.jg_push_kinds() || coalesce(p.prefs, '{}'::jsonb), 'hour', coalesce(p.hour, 8), 'tz', p.tz)
  from (select auth.uid() as id) me left join public.jg_push_prefs p on p.player_id = me.id
  where me.id is not null
$$;

-- p: the switches that changed, {kind: true|false}; p_hour: 0 to 23; p_tz: the device's time zone (kept only if it's real).
create or replace function public.jg_push_prefs_save(p jsonb default '{}'::jsonb, p_hour int default null, p_tz text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); clean jsonb; v_tz text;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if p is not null and jsonb_typeof(p) <> 'object' then raise exception 'Bad settings.'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into clean
    from jsonb_each(coalesce(p, '{}'::jsonb)) where public.jg_push_kinds() ? key and jsonb_typeof(value) = 'boolean';
  if p_hour is not null and p_hour not between 0 and 23 then raise exception 'Bad hour.'; end if;
  if p_tz is not null and length(p_tz) <= 64 then
    begin perform now() at time zone p_tz; v_tz := p_tz; exception when others then v_tz := null; end;
  end if;
  insert into public.jg_push_prefs as x (player_id, prefs, hour, tz) values (me, clean, coalesce(p_hour, 8), coalesce(v_tz, 'America/Chicago'))
  on conflict (player_id) do update set prefs = x.prefs || clean, hour = coalesce(p_hour, x.hour), tz = coalesce(v_tz, x.tz), updated_at = now();
  return public.jg_push_prefs_get();
end $$;

-- For jg-push (service role): which of these players want this kind of notification.
create or replace function public.jg_push_who(p_ids uuid[], p_kind text) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct i), '{}') from unnest(p_ids) i where public.jg_push_wants(i, p_kind)
$$;

-- ⌛ Gifts that disappear within the hour and nobody collected, for players who want to hear (and have a device on).
-- Claims each gift once and gives one line per player: [{ to, n, mins }].
create or replace function public.jg_gifts_due() returns jsonb language plpgsql security definer set search_path = '' as $$
declare h interval := make_interval(hours => public.jg_brick_rule('friend_hours')); out jsonb;
begin
  with c as (
    update public.jg_brick_gifts g set end_pushed_at = now()
    where g.collected_at is null and g.end_pushed_at is null
      and g.created_at + h <= now() + interval '1 hour' and g.created_at + h > now() + interval '5 minutes'
      and public.jg_push_wants(g.to_id, 'gift_end') and exists (select 1 from public.jg_push_subs s where s.player_id = g.to_id)
    returning g.to_id, g.n, g.created_at + h as ends)
  select coalesce(jsonb_agg(jsonb_build_object('to', to_id, 'n', n, 'mins', mins)), '[]'::jsonb) into out
    from (select to_id, sum(n) as n, greatest(1, round(extract(epoch from min(ends) - now()) / 60))::int as mins from c group by to_id) q;
  return out;
end $$;

-- 🧩 Players whose daily reminder hour is now (in their own time zone), each once a day, with the daily puzzles they
-- haven't finished today: [{ to, left: ['fours', 'five', 'sudogku'] }]. Someone who already played them all gets nothing.
-- The day numbers match each game's own: Daily Fours #1 Dec 27, Daily Five #1 Dec 28, Daily Sudogku #1 Dec 30, 2026.
create or replace function public.jg_daily_due() returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  with c as (
    update public.jg_push_prefs p set daily_sent = (now() at time zone p.tz)::date
    where (p.prefs ->> 'daily')::boolean and extract(hour from now() at time zone p.tz) = p.hour
      and p.daily_sent is distinct from (now() at time zone p.tz)::date
      and exists (select 1 from public.jg_push_subs s where s.player_id = p.player_id)
    returning p.player_id, (now() at time zone p.tz)::date as d),
  l as (
    select c.player_id, array_remove(array[
      case when coalesce((select f.days ? ((c.d - date '2026-12-27') + 1)::text from public.daily_fours_progress f where f.player_id = c.player_id), false) then null else 'fours' end,
      case when coalesce((select v.days ? ((c.d - date '2026-12-28') + 1)::text from public.daily_five_progress v where v.player_id = c.player_id), false) then null else 'five' end,
      case when exists (select 1 from public.dogdoku_daily s where s.player_id = c.player_id and s.day = (c.d - date '2026-12-30') + 1) then null else 'sudogku' end
    ], null) as left_ from c)
  select coalesce(jsonb_agg(jsonb_build_object('to', player_id, 'left', to_jsonb(left_))), '[]'::jsonb) into out from l where cardinality(left_) > 0;
  return out;
end $$;

-- For the cron (notify_prefs_cron.sql): is anything waiting, so jg-push is only called when there's something to send?
create or replace function public.jg_push_extra_waiting() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jg_push_prefs p where (p.prefs ->> 'daily')::boolean
                   and extract(hour from now() at time zone p.tz) = p.hour and p.daily_sent is distinct from (now() at time zone p.tz)::date
                   and exists (select 1 from public.jg_push_subs s where s.player_id = p.player_id))
      or exists (select 1 from public.jg_brick_gifts g
                 where g.collected_at is null and g.end_pushed_at is null and g.created_at > now() - interval '2 days'
                   and g.created_at + make_interval(hours => public.jg_brick_rule('friend_hours')) <= now() + interval '1 hour'
                   and g.created_at + make_interval(hours => public.jg_brick_rule('friend_hours')) > now() + interval '5 minutes'
                   and public.jg_push_wants(g.to_id, 'gift_end') and exists (select 1 from public.jg_push_subs s where s.player_id = g.to_id))
$$;

revoke all on function public.jg_push_kinds(), public.jg_push_wants(uuid, text), public.jg_push_prefs_get(), public.jg_push_prefs_save(jsonb, int, text),
  public.jg_push_who(uuid[], text), public.jg_gifts_due(), public.jg_daily_due(), public.jg_push_extra_waiting() from public, anon, authenticated;
grant execute on function public.jg_push_prefs_get(), public.jg_push_prefs_save(jsonb, int, text) to authenticated;
grant execute on function public.jg_push_who(uuid[], text), public.jg_gifts_due(), public.jg_daily_due() to service_role;
