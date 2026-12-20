-- James Games: ⏸️ pause a live online game and finish it later.
-- In a live game (Yaniv, Casino…) any player can ask to stop and finish later; when everyone says OK, the host's
-- device saves the whole game here and the room closes. The game shows in the "⏸️ Paused games" list at the top of
-- the home page for every signed-in player in it. Whoever taps ▶️ Resume opens the room again as the host, and the
-- others get a 🔔 notification ("Mom is ready to finish Yaniv!") and a ▶️ Join button in the same list.
-- The shared code is pinochle/js/pause.js; notifications go through supabase/functions/jg-push.
--
-- Needs pinochle/supabase/pinochle.sql and stats/supabase/async_games.sql (for jg_push_subs).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

create table if not exists public.jg_paused_games (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),   -- the game's folder, e.g. 'yaniv'
  label text not null default '',                           -- the game's name with its emoji
  players uuid[] not null,                                  -- the family accounts in the game
  names jsonb not null default '[]',                        -- everyone's name in seat order (guests and computers too)
  state jsonb not null,                                     -- the host's whole game, as that game saves it
  summary text,                                             -- e.g. "Round 3, Mom 45 · Dad 30"
  status text not null default 'paused' check (status in ('paused', 'open')),
  host uuid,                                                -- who re-opened the room (status 'open')
  code text,                                                -- the room code to join (status 'open')
  paused_by uuid references public.pinochle_players (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- When the last "ready to finish" notification went out (jg-push sends at most one per game every 10 minutes).
alter table public.jg_paused_games add column if not exists notified_at timestamptz;
create index if not exists jg_paused_games_players on public.jg_paused_games using gin (players);
alter table public.jg_paused_games enable row level security;   -- read and write only through the functions below
revoke all on public.jg_paused_games from anon, authenticated;

create or replace function public.jg_paused_json(g public.jg_paused_games, with_state boolean)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'game', g.game, 'label', g.label, 'names', g.names, 'summary', g.summary,
    'status', g.status, 'host', g.host, 'code', g.code, 'pausedBy', g.paused_by, 'createdAt', g.created_at, 'updatedAt', g.updated_at,
    'hostName', (select name from pinochle_players where id = g.host),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb) from pinochle_players p where p.id = any (g.players)))
  || case when with_state then jsonb_build_object('state', g.state) else '{}'::jsonb end;
$$;

-- Save a paused game (the host calls this once everyone said OK). p_players: the signed-in players' accounts.
create or replace function public.jg_pause_save(p_game text, p_label text, p_players uuid[], p_names jsonb, p_state jsonb, p_summary text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jg_paused_games;
  ids uuid[];
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  select array_agg(distinct x) into ids from unnest(coalesce(p_players, '{}') || me) x where exists (select 1 from pinochle_players where id = x);
  if cardinality(ids) > 12 then raise exception 'Too many players.'; end if;
  if pg_column_size(p_state) > 500000 then raise exception 'The game is too big to save.'; end if;
  if (select count(*) from jg_paused_games where paused_by = me and created_at > now() - interval '1 day') >= 50 then
    raise exception 'That''s a lot of paused games today!';
  end if;
  insert into jg_paused_games (game, label, players, names, state, summary, paused_by)
  values (p_game, left(coalesce(p_label, ''), 40), ids, coalesce(p_names, '[]'), p_state, left(p_summary, 200), me)
  returning * into g;
  return jg_paused_json(g, false);
end $$;

-- Your paused games (and the ones someone has re-opened, waiting for you to join).
create or replace function public.jg_pause_list(p_game text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jg_paused_json(g, false) order by (g.status = 'open') desc, g.updated_at desc), '[]'::jsonb)
  from jg_paused_games g where auth.uid() = any (g.players) and (p_game is null or g.game = p_game);
$$;

-- Re-open a paused game: you become the host. Returns the saved game. p_code: the new room's code.
-- If someone else already re-opened it, you get it back with their room code to join instead (no state).
create or replace function public.jg_pause_resume(p_id uuid, p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jg_paused_games;
begin
  select * into g from jg_paused_games where id = p_id and me = any (players) for update;
  if not found then raise exception 'That paused game wasn''t found. Maybe someone already finished it.'; end if;
  if g.status = 'open' and g.host is distinct from me and g.updated_at > now() - interval '30 minutes' then
    return jg_paused_json(g, false);
  end if;
  update jg_paused_games set status = 'open', host = me, code = upper(left(p_code, 12)), updated_at = now()
  where id = p_id returning * into g;
  return jg_paused_json(g, true);
end $$;

-- The host gives the game back to the list (they left before everyone came back): saves the latest state.
create or replace function public.jg_pause_release(p_id uuid, p_state jsonb default null, p_summary text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update jg_paused_games set status = 'paused', host = null, code = null, updated_at = now(),
    state = coalesce(p_state, state), summary = coalesce(left(p_summary, 200), summary)
  where id = p_id and host = auth.uid();
end $$;

-- Everyone is back (or the game is over): take it off the list.
create or replace function public.jg_pause_done(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  delete from jg_paused_games where id = p_id and auth.uid() = any (players);
$$;

revoke all on function public.jg_paused_json(public.jg_paused_games, boolean) from public, anon, authenticated;
revoke all on function public.jg_pause_save(text, text, uuid[], jsonb, jsonb, text) from public, anon;
revoke all on function public.jg_pause_list(text) from public, anon;
revoke all on function public.jg_pause_resume(uuid, text) from public, anon;
revoke all on function public.jg_pause_release(uuid, jsonb, text) from public, anon;
revoke all on function public.jg_pause_done(uuid) from public, anon;
grant execute on function public.jg_pause_save(text, text, uuid[], jsonb, jsonb, text) to authenticated;
grant execute on function public.jg_pause_list(text) to authenticated;
grant execute on function public.jg_pause_resume(uuid, text) to authenticated;
grant execute on function public.jg_pause_release(uuid, jsonb, text) to authenticated;
grant execute on function public.jg_pause_done(uuid) to authenticated;

-- The notification sender (supabase/functions/jg-push) reads and updates paused games with the service role key.
grant select, update on public.jg_paused_games to service_role;
