-- 📅 Daily Sudogku (Dec 2026): the same 10×10 puzzle for everyone each day, and today's board of the fastest times.
-- Also 📬 Sudogku challenges: adds 'dogdoku' to the game lists that challenges go through (jg_async_offer, jg_brick_duel;
-- jg_rivals has no list any more), by editing the live functions in place, so whatever other games are in those lists stay.
-- Uses the shared accounts (pinochle_players), jg_can_see() (friends) and the Bricks (stats/supabase/bricks.sql). Safe to run again.
-- Day 1 is Dec 30, 2026: keep dogdoku_daily_today() in step with DAILY_START in dogdoku/engine.js.

create table if not exists public.dogdoku_daily (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  day int not null,
  solved boolean not null,
  secs int not null,                   -- the clock (time away from the page doesn't count)
  lost int not null default 0,         -- ❤️ lost
  sniffs int not null default 0,       -- 👃 sniffs used
  score int not null,                  -- secs + 30 for each ❤️ lost or 👃 sniff: the time on the board
  at timestamptz not null default now(),
  primary key (player_id, day)
);
create index if not exists dogdoku_daily_by_day on public.dogdoku_daily (day, score) where solved;
alter table public.dogdoku_daily enable row level security;
revoke all on public.dogdoku_daily from anon, authenticated;

create or replace function public.dogdoku_daily_today() returns int language sql stable set search_path = '' as $$
  select ((now() at time zone 'utc')::date - date '2026-12-30') + 1
$$;

-- How everyone did on one day: numbers only, plus me and my 👥 friends by name (jg_can_see).
-- place: where a solved time ranks among everyone's that day (ties share a place).
create or replace function public.dogdoku_daily_day(p_day int) returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select d.*, case when d.solved then rank() over (partition by d.solved order by d.score) end as place
    from public.dogdoku_daily d where d.day = p_day
  )
  select jsonb_build_object(
    'played', (select count(*) from r),
    'solved', (select count(*) from r where solved),
    'best', (select min(score) from r where solved),
    'mine', (select jsonb_build_object('solved', solved, 'score', score, 'place', place) from r where player_id = auth.uid()),
    'people', case when auth.uid() is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', r.player_id, 'name', pl.name, 'solved', r.solved, 'score', r.score, 'place', r.place)
        order by r.solved desc, r.score, r.at)
      from r join public.pinochle_players pl on pl.id = r.player_id
      where r.player_id = auth.uid() or public.jg_can_see(r.player_id)), '[]'::jsonb) end)
$$;

-- Save today's result. Only an account's first result for a day counts (a later one changes nothing). A day's result must
-- come in around its day (time zones and a late connection get some slack). Gives back dogdoku_daily_day() for that day.
create or replace function public.dogdoku_daily_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t int := public.dogdoku_daily_today(); d int; s int; l int; h int; ok boolean;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'not signed in'; end if;
  if (p ->> 'day') !~ '^[1-9]\d{0,4}$' or (p ->> 'secs') !~ '^\d{1,6}$' then raise exception 'bad result'; end if;
  d := (p ->> 'day')::int;
  if d < t - 2 or d > t + 1 then raise exception 'too late for that day'; end if;
  s := greatest((p ->> 'secs')::int, 1);
  l := least(greatest(coalesce((p ->> 'lost')::int, 0), 0), 3);
  h := least(greatest(coalesce((p ->> 'sniffs')::int, 0), 0), 2);
  ok := coalesce((p ->> 'solved')::boolean, false) and l < 3;
  insert into public.dogdoku_daily (player_id, day, solved, secs, lost, sniffs, score)
  values (me, d, ok, s, l, h, s + 30 * (l + h))
  on conflict do nothing;
  return public.dogdoku_daily_day(d);
end $$;

revoke all on function public.dogdoku_daily_save(jsonb) from public, anon;
grant execute on function public.dogdoku_daily_save(jsonb) to authenticated;
grant execute on function public.dogdoku_daily_day(int) to anon, authenticated;

-- 🧱 Bricks for the day's own puzzle, once each, like Daily Fours and Daily Five ('daily' when solved, 'daily_try' when not).
create or replace function public.dogdoku_daily_bricks() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.jg_brick_play(new.player_id);
    perform public.jg_give_bricks(new.player_id, 'daily', public.jg_brick_rule(case when new.solved then 'daily' else 'daily_try' end), 'dd:' || new.day);
  exception when others then null;   -- a Bricks problem must never stop a result from being saved
  end;
  return null;
end $$;
revoke all on function public.dogdoku_daily_bricks() from public, anon, authenticated;
drop trigger if exists jg_bricks on public.dogdoku_daily;
create trigger jg_bricks after insert on public.dogdoku_daily for each row execute function public.dogdoku_daily_bricks();

-- 📬 Challenges: add 'dogdoku' after 'treat-tray' in the lists that still have one, in the functions as they are live now.
do $$
declare f text; def text;
begin
  foreach f in array array['jg_rivals', 'jg_async_offer', 'jg_brick_duel'] loop
    select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f limit 1;
    if def is null or position('''dogdoku''' in def) > 0 then continue; end if;
    if position('''treat-tray''' in def) = 0 then continue; end if;   -- no list of games (jg_rivals counts every game since Dec 31, 2026)
    execute regexp_replace(def, '''treat-tray''', '''treat-tray'', ''dogdoku''');   -- the first one only
  end loop;
end $$;
