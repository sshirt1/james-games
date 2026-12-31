-- 🔥 Most played this week: the order of the home page's games (popular.js, index.html, ways.js).
-- The home page shows games most played first (A to Z is one tap away). It needs only the order, so that's all anyone
-- can read: no counts, no devices, no names. A timer works it out every 3 hours from the last 7 days of jg_usage
-- (usage.sql) into jg_popular, so a page's question is one tiny read, and each device asks at most every 6 hours.
-- Players = devices that started or joined the game (test browsers are never logged, see jg_log); ties go to more plays.
-- A race page counts for its game (dogdoku-race is Sudogku), and Mystery Colors for Color Corner.
-- Needs usage.sql and pg_cron (game_nights_cron.sql). Safe to run again.

create table if not exists public.jg_popular (
  game text primary key, players int not null, plays int not null, at timestamptz not null default now()
);
alter table public.jg_popular enable row level security;   -- no policies: only the functions below read or write it
revoke all on public.jg_popular from public, anon, authenticated;

create or replace function public.jg_popular_refresh()
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from jg_popular where true;
  insert into jg_popular (game, players, plays, at)
  select g, count(distinct device), count(*), now()
  from (select case when game = 'mystery-colors' then 'color-corner' else regexp_replace(game, '-race$', '') end as g, device
        from jg_usage where kind in ('start', 'join') and at >= now() - interval '7 days') u
  group by g;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.jg_popular_refresh() from public, anon, authenticated;

-- { at: when it was worked out, order: [game folders, most played first] }. Games nobody played this week aren't in it.
create or replace function public.jg_popular()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('at', (select max(at) from jg_popular),
    'order', coalesce((select jsonb_agg(game order by players desc, plays desc, game) from jg_popular), '[]'::jsonb));
$$;
revoke all on function public.jg_popular() from public;
grant execute on function public.jg_popular() to anon, authenticated;

select public.jg_popular_refresh();
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('jg-popular', '13 */3 * * *', 'select public.jg_popular_refresh()');
  end if;
end $$;
