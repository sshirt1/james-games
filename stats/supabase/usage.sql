-- James Games: private usage counts (how many people visit, and which games get played),
-- shown on stats/usage.html to the site's owner(s) only.
--
-- Run this whole file once in Supabase (SQL Editor → New query → paste → Run). It is safe to run again.
-- Then make yourself the owner (use your name as it shows on the Leaderboard):
--
--     select jg_make_owner('James');
--
-- What is recorded: a made-up device number (kept only in that device's browser), the game,
-- whether the page was opened or a game was started, whether someone was signed in, and the time.
-- No names, no IP addresses, nothing typed in the games.

create table if not exists public.jg_owners (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.jg_owners enable row level security;   -- no policies: only the functions below read it

create table if not exists public.jg_usage (
  id bigserial primary key,
  at timestamptz not null default now(),
  device text not null check (device ~ '^[a-z0-9]{8,32}$'),
  kind text not null check (kind in ('open', 'start', 'join')),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  signed_in boolean not null default false
);
create index if not exists jg_usage_at on public.jg_usage (at);
create index if not exists jg_usage_device on public.jg_usage (device, game, kind, at);
alter table public.jg_usage enable row level security;    -- no policies: nobody can read or change rows directly

-- Called by every page: kind 'open' (page opened), 'start' (a game started on this device, offline
-- or as the host) or 'join' (an online game started for someone who joined it).
create or replace function public.jg_log(p_device text, p_kind text, p_game text, p_signed boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_device !~ '^[a-z0-9]{8,32}$' or p_kind not in ('open', 'start', 'join') or p_game !~ '^[a-z0-9-]{1,32}$' then
    return;   -- quietly ignore anything odd
  end if;
  -- don't count reloads: one 'open' per device and game every 30 minutes, one start every 15 seconds
  if exists (select 1 from jg_usage where device = p_device and game = p_game and kind = p_kind
             and at > now() - case when p_kind = 'open' then interval '30 minutes' else interval '15 seconds' end) then
    return;
  end if;
  insert into jg_usage (device, kind, game, signed_in) values (p_device, p_kind, p_game, coalesce(p_signed, false));
end $$;
grant execute on function public.jg_log(text, text, text, boolean) to anon, authenticated;

-- Is the signed-in player an owner? (The Leaderboard shows the 📈 Usage button only to owners.)
create or replace function public.jg_am_owner()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jg_owners where player_id = auth.uid());
$$;
grant execute on function public.jg_am_owner() to anon, authenticated;

-- Make a player an owner. Only from the SQL Editor: the website can't call it.
create or replace function public.jg_make_owner(p_name text)
returns text
language plpgsql security definer set search_path = public as $$
declare who uuid; nm text;
begin
  select id, name into who, nm from pinochle_players where lower(name) = lower(btrim(coalesce(p_name, '')));
  if who is null then raise exception 'No player called "%". Check the spelling on the Leaderboard.', p_name; end if;
  insert into jg_owners (player_id) values (who) on conflict do nothing;
  return nm || ' can now open the 📈 Usage page (from the Leaderboard, while signed in).';
end $$;
revoke all on function public.jg_make_owner(text) from public, anon, authenticated;

-- Everything the Usage page shows, for owners only. p_tz is the viewer's time zone, so "today" is their today.
create or replace function public.jg_usage_summary(p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz text := case when exists (select 1 from pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
  today timestamptz := date_trunc('day', now() at time zone tz) at time zone tz;
  res jsonb;
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then
    raise exception 'not_owner';
  end if;
  select jsonb_build_object(
    'tz', tz,
    'since', (select min(at) from jg_usage),
    'people', jsonb_build_object(
      'today', (select count(distinct device) from jg_usage where at >= today),
      'week', (select count(distinct device) from jg_usage where at >= today - interval '6 days'),
      'month', (select count(distinct device) from jg_usage where at >= today - interval '29 days'),
      'all', (select count(distinct device) from jg_usage),
      'signedWeek', (select count(distinct device) from jg_usage where at >= today - interval '6 days' and signed_in)),
    'games', coalesce((select jsonb_agg(g order by (g ->> 'startsWeek')::int desc, (g ->> 'opensWeek')::int desc, g ->> 'game') from (
      select jsonb_build_object(
        'game', game,
        'opensToday', count(*) filter (where kind = 'open' and at >= today),
        'opensWeek', count(*) filter (where kind = 'open' and at >= today - interval '6 days'),
        'opensAll', count(*) filter (where kind = 'open'),
        'startsToday', count(*) filter (where kind = 'start' and at >= today),
        'startsWeek', count(*) filter (where kind = 'start' and at >= today - interval '6 days'),
        'startsAll', count(*) filter (where kind = 'start'),
        'joinsWeek', count(*) filter (where kind = 'join' and at >= today - interval '6 days'),
        'joinsAll', count(*) filter (where kind = 'join'),
        'peopleWeek', count(distinct device) filter (where at >= today - interval '6 days'),
        'peopleAll', count(distinct device)) as g
      from jg_usage group by game) x), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'people', (select count(distinct device) from jg_usage where at >= (d at time zone tz) and at < ((d + interval '1 day') at time zone tz)),
        'starts', (select count(*) from jg_usage where kind in ('start', 'join') and at >= (d at time zone tz) and at < ((d + interval '1 day') at time zone tz)))
        order by d)
      from generate_series((today at time zone tz) - interval '29 days', (today at time zone tz), interval '1 day') d),
    -- games played per day and game over the last 30 days, so the page can split them into
    -- card, board and kids games (the page knows which game is which)
    'dayGames', coalesce((select jsonb_agg(jsonb_build_object('day', dd, 'game', game, 'starts', s, 'joins', j) order by dd, game) from (
      select to_char(at at time zone tz, 'YYYY-MM-DD') as dd, game,
             count(*) filter (where kind = 'start') as s, count(*) filter (where kind = 'join') as j
      from jg_usage
      where kind in ('start', 'join') and at >= today - interval '29 days'
      group by 1, 2) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.jg_usage_summary(text) from public, anon;
grant execute on function public.jg_usage_summary(text) to authenticated;
