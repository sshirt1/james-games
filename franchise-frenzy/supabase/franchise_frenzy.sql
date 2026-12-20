-- Franchise Frenzy: cloud saves for signed-in players, and the leaderboard (ranked by level).
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
-- Until it is run, the game keeps each player's franchise on their device.

-- ---------------------------------------------------------------- table
create table if not exists public.franchise_frenzy_saves (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  state jsonb not null,                  -- the whole save, as the game keeps it (franchise-frenzy/engine.js newGame())
  level int not null default 1,          -- the level they are on (1 = first); levels below it are won
  trophies int not null default 0,
  athletes int not null default 0,       -- different star athletes collected
  events int not null default 0,         -- events played (reached at least one prize)
  event_prizes int not null default 0,   -- event prizes won in all
  franchise text not null default '',    -- e.g. "Lakeside Lions"
  rev int not null default 0,            -- goes up by one every save, so two devices don't overwrite each other
  updated_at timestamptz not null default now()
);

-- Each player's prizes in each event (filled in by franchise_frenzy_save from the save's event).
-- score = prizes won + how far to the next one (0–30); every player's goals are sized to their level.
create table if not exists public.franchise_frenzy_event_scores (
  slot int not null,                     -- which event: 3½-day slots counted from Monday 5 Jan 2026 (UTC)
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  event text not null default '',
  score numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (slot, player_id)
);

-- Nobody reads or writes the tables directly: only through the functions below.
alter table public.franchise_frenzy_saves enable row level security;
alter table public.franchise_frenzy_event_scores enable row level security;

-- ---------------------------------------------------------------- my save
create or replace function public.franchise_frenzy_load()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('state', state, 'rev', rev, 'updatedAt', updated_at)
  from franchise_frenzy_saves where player_id = auth.uid();
$$;

-- Save. p_rev is the rev this device last saw. If another device saved since then, nothing is saved
-- and the newer save comes back ({ ok: false, state, rev }) so the game can pick the one that's further along.
create or replace function public.franchise_frenzy_save(p_state jsonb, p_rev int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  cur franchise_frenzy_saves%rowtype;
  lvl int;
  ath int;
  fr text;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Unknown player account.'; end if;
  if jsonb_typeof(p_state) <> 'object' or octet_length(p_state::text) > 500000 then raise exception 'Bad save.'; end if;
  if coalesce(p_state ->> 'level', '') !~ '^[0-9]{1,6}$' then raise exception 'Bad level.'; end if;

  select * into cur from franchise_frenzy_saves where player_id = me for update;
  if found and coalesce(p_rev, -1) < cur.rev then
    return jsonb_build_object('ok', false, 'state', cur.state, 'rev', cur.rev);
  end if;

  lvl := (p_state ->> 'level')::int + 1;
  select count(*) into ath from jsonb_each(coalesce(p_state -> 'cards', '{}'::jsonb)) c
    where jsonb_typeof(c.value) = 'number' and (c.value #>> '{}')::numeric > 0;
  fr := left(trim(coalesce(p_state #>> '{franchise,city}', '') || ' ' || coalesce(p_state #>> '{franchise,mascot}', '')), 60);

  insert into franchise_frenzy_saves (player_id, state, level, trophies, athletes, events, event_prizes, franchise, rev, updated_at)
  values (me, p_state, lvl,
    case when (p_state ->> 'trophies') ~ '^[0-9]{1,6}$' then (p_state ->> 'trophies')::int else 0 end, ath,
    case when (p_state ->> 'eventsPlayed') ~ '^[0-9]{1,6}$' then (p_state ->> 'eventsPlayed')::int else 0 end,
    case when (p_state ->> 'eventTiers') ~ '^[0-9]{1,7}$' then (p_state ->> 'eventTiers')::int else 0 end,
    fr, 1, now())
  on conflict (player_id) do update set state = excluded.state, level = excluded.level, trophies = excluded.trophies,
    athletes = excluded.athletes, events = excluded.events, event_prizes = excluded.event_prizes, franchise = excluded.franchise,
    rev = franchise_frenzy_saves.rev + 1, updated_at = now();

  -- this event's score, for the event leaderboard
  if coalesce(p_state #>> '{event,slot}', '') ~ '^-?[0-9]{1,6}$' and coalesce(p_state #>> '{event,score}', '') ~ '^[0-9]{1,2}(\.[0-9]+)?$' then
    insert into franchise_frenzy_event_scores (slot, player_id, event, score, updated_at)
    values ((p_state #>> '{event,slot}')::int, me, left(coalesce(p_state #>> '{event,id}', ''), 20),
      least((p_state #>> '{event,score}')::numeric, 30), now())
    on conflict (slot, player_id) do update set score = excluded.score, event = excluded.event, updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'rev', (select rev from franchise_frenzy_saves where player_id = me));
end $$;

-- ---------------------------------------------------------------- leaderboard (the game's 🏆 and stats/)
-- Ranked by level. games and wins are seasons won (levels finished), like Dogdoku's levels.
-- Every player (for medals and the public 🌟 trophies, jg_trophies() in stats/supabase/medals.sql). Not callable from the site.
create or replace function public.franchise_frenzy_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'level')::int desc, (x ->> 'athletes')::int desc, x ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name,
      'games', s.level - 1, 'wins', s.level - 1, 'level', s.level, 'trophies', s.trophies,
      'athletes', s.athletes, 'events', s.events, 'eventPrizes', s.event_prizes,
      'franchise', s.franchise, 'updatedAt', s.updated_at) as x
    from franchise_frenzy_saves s join pinochle_players pl on pl.id = s.player_id
  ) t;
$$;

-- The standings people see: only you and your 👥 friends (jg_can_see in pinochle/supabase/pinochle.sql).
create or replace function public.franchise_frenzy_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(franchise_frenzy_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;
revoke all on function public.franchise_frenzy_leaderboard_all() from public, anon, authenticated;

-- One event's leaderboard: most prizes first.
create or replace function public.franchise_frenzy_event_leaderboard(p_slot int)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'score', e.score,
      'level', coalesce(s.level, 1), 'franchise', coalesce(s.franchise, ''))
    order by e.score desc, e.updated_at), '[]'::jsonb)
  from franchise_frenzy_event_scores e
  join pinochle_players pl on pl.id = e.player_id
  left join franchise_frenzy_saves s on s.player_id = e.player_id
  where e.slot = p_slot and (not pl.hidden or pl.id = auth.uid());
$$;

revoke all on function public.franchise_frenzy_load() from public, anon;
grant execute on function public.franchise_frenzy_load() to authenticated;
revoke all on function public.franchise_frenzy_save(jsonb, int) from public, anon;
grant execute on function public.franchise_frenzy_save(jsonb, int) to authenticated;
grant execute on function public.franchise_frenzy_leaderboard() to anon, authenticated;
grant execute on function public.franchise_frenzy_event_leaderboard(int) to anon, authenticated;

-- Medals for Franchise Frenzy are in stats/supabase/medals.sql: run that file again after this one.
