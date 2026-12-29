-- James Games: 📡 how many live messages the online games use, for the owner's 📈 Usage page (stats/usage.html).
-- Supabase's free plan has 2 million a month and 100 a second for the whole site. Sent by pinochle/js/meter.js.
--
-- Run usage.sql first (it makes jg_owners), then this whole file once in Supabase (SQL Editor → New query → paste →
-- Run). It is safe to run again. Only numbers are kept: how many messages, for which game, in which minute.

create table if not exists public.jg_message_minutes (
  at timestamptz not null,
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  n int not null,
  primary key (at, game)
);
create table if not exists public.jg_message_days (
  day date not null,                                         -- in UTC, like Supabase's own counting
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  n bigint not null,
  primary key (day, game)
);
alter table public.jg_message_minutes enable row level security;   -- no policies: only the functions below
alter table public.jg_message_days enable row level security;
revoke all on public.jg_message_minutes, public.jg_message_days from anon, authenticated;

-- A device adds what it caused in the last minute. Returns the percent of a month's 2 million used in the last 30 days.
-- p_b: about how many bytes went out to it (jg_data_days, shown by limits.sql).
create table if not exists public.jg_data_days (day date, game text, b bigint not null, primary key (day, game));
alter table public.jg_data_days enable row level security;
revoke all on public.jg_data_days from anon, authenticated;
drop function if exists public.jg_messages_add(text, int);   -- the old version without p_b
create or replace function public.jg_messages_add(p_game text, p_n int, p_b int default 0)
returns int
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if coalesce(p_game, '') !~ '^[a-z0-9-]{1,32}$' then return 0; end if;
  if p_b between 1 and 50000000 then
    insert into jg_data_days as x (day, game, b) values (d, p_game, p_b) on conflict (day, game) do update set b = x.b + excluded.b;
  end if;
  if coalesce(p_n, 0) < 1 or p_n > 50000 then return 0; end if;
  insert into jg_message_minutes as m (at, game, n) values (date_trunc('minute', now()), p_game, p_n)
    on conflict (at, game) do update set n = least(m.n::bigint + excluded.n, 2000000000)::int;
  insert into jg_message_days as m (day, game, n) values (d, p_game, p_n)
    on conflict (day, game) do update set n = m.n + excluded.n;
  if random() < 0.01 then
    delete from jg_message_minutes where at < now() - interval '31 days';
    delete from jg_message_days where day < d - 400;
  end if;
  return (select coalesce(sum(n), 0) * 100 / 2000000 from jg_message_days where day > d - 30)::int;
end $$;
revoke all on function public.jg_messages_add(text, int, int) from public;
grant execute on function public.jg_messages_add(text, int, int) to anon, authenticated;

-- For owners only: the last 30 days' total and by game, when counting began, and the busiest minute.
create or replace function public.jg_messages_summary()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if not exists (select 1 from jg_owners where player_id = auth.uid()) then raise exception 'not_owner'; end if;
  return jsonb_build_object(
    'since', (select min(day) from jg_message_days),
    'month', (select coalesce(sum(n), 0) from jg_message_days where day > d - 30),
    'week', (select coalesce(sum(n), 0) from jg_message_days where day > d - 7),
    'today', (select coalesce(sum(n), 0) from jg_message_days where day = d),
    'days', (select count(distinct day) from generate_series((select min(day) from jg_message_days), d, '1 day') g(day) where g.day > d - 30),
    'peak', (select jsonb_build_object('at', at, 'perSecond', round(sum(n) / 60.0, 1)) from jg_message_minutes group by at order by sum(n) desc limit 1),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('game', game, 'n', n) order by n desc), '[]'::jsonb)
              from (select game, sum(n) n from jg_message_days where day > d - 30 group by game) x));
end $$;
revoke all on function public.jg_messages_summary() from public, anon;
grant execute on function public.jg_messages_summary() to authenticated;
