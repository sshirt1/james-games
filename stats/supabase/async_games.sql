-- James Games: take-your-time games (play a move, come back later), shared by every game that wants them.
-- Word Garden is the first. Each game is one row in jg_async_games: who is playing, whose move it is, and the
-- game's whole state as JSON (the game's own code makes the moves; the database checks it's your turn and
-- that nobody moved at the same time). The home page's "🔔 Your move" list reads it too.
--
-- Also here: the push notification subscriptions (🔔 "It's your move!" on a phone or iPad, when James Games is
-- on the Home Screen). The notifications are sent by the Supabase Edge Function in
-- supabase/functions/jg-push/index.ts, which reads these tables with the service key.
--
-- Needs pinochle/supabase/pinochle.sql (the family accounts). Run this whole file once:
-- Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- ---------------------------------------------------------------- the games
create table if not exists public.jg_async_games (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),  -- the game's folder, e.g. 'word-garden'
  label text not null default '',                          -- the game's name with its emoji, for lists and notifications
  players uuid[] not null,                                 -- family accounts, in turn order
  turn uuid,                                               -- whose move it is (null when the game is over)
  status text not null default 'active' check (status in ('active', 'done')),
  state jsonb not null,                                    -- the game's own state (its code reads and writes it)
  version int not null default 1,                          -- goes up by one with every move
  summary text,                                            -- the last thing that happened, e.g. "Mom played GARDEN for 24"
  winners uuid[],
  last_mover uuid,
  hidden uuid[] not null default '{}',                     -- players who took a finished game off their list
  pushed int not null default 0,                           -- the version the last notification was sent for
  created_by uuid not null references public.pinochle_players (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jg_async_games_players on public.jg_async_games using gin (players);
create index if not exists jg_async_games_turn on public.jg_async_games (turn) where status = 'active';

-- Only the players in a game can read it; nobody writes the table directly (only through the functions below).
alter table public.jg_async_games enable row level security;
drop policy if exists jg_async_read on public.jg_async_games;
create policy jg_async_read on public.jg_async_games for select using (auth.uid() = any (players));
revoke insert, update, delete on public.jg_async_games from anon, authenticated;
grant select on public.jg_async_games to authenticated;

-- Live updates: a game that's open on a screen changes as soon as the other player moves.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jg_async_games') then
    alter publication supabase_realtime add table public.jg_async_games;
  end if;
end $$;

-- A game as the site reads it, with the players' names (and the state only when asked for).
create or replace function public.jg_async_json(g public.jg_async_games, with_state boolean)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'game', g.game, 'label', g.label, 'turn', g.turn, 'status', g.status, 'version', g.version,
    'summary', g.summary, 'winners', to_jsonb(g.winners), 'lastMover', g.last_mover,
    'createdBy', g.created_by, 'createdAt', g.created_at, 'updatedAt', g.updated_at,
    'players', (select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(p.name, '?')) order by u.k)
                from unnest(g.players) with ordinality as u (id, k) left join pinochle_players p on p.id = u.id)
  ) || case when with_state then jsonb_build_object('state', g.state) else '{}'::jsonb end;
$$;

-- ---------------------------------------------------------------- starting a game
-- p_players: everyone in the game, in turn order (you must be one of them); p_turn: who moves first.
create or replace function public.jg_async_create(p_game text, p_label text, p_players uuid[], p_turn uuid, p_state jsonb, p_summary text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jg_async_games;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if p_players is null or cardinality(p_players) < 2 or cardinality(p_players) > 8 then raise exception 'A game needs 2 to 8 players.'; end if;
  if (select count(distinct x) from unnest(p_players) x) <> cardinality(p_players) then raise exception 'A player is in the game twice.'; end if;
  if not (me = any (p_players)) then raise exception 'You must be in the game.'; end if;
  if (select count(*) from pinochle_players where id = any (p_players)) <> cardinality(p_players) then raise exception 'A player wasn''t found.'; end if;
  if p_turn is null or not (p_turn = any (p_players)) then raise exception 'Pick who goes first.'; end if;
  if pg_column_size(p_state) > 300000 then raise exception 'The game is too big to save.'; end if;
  if (select count(*) from jg_async_games where created_by = me and created_at > now() - interval '1 day') >= 100 then
    raise exception 'That''s a lot of new games today! Try again tomorrow.';
  end if;
  insert into jg_async_games (game, label, players, turn, state, summary, created_by, last_mover)
  values (p_game, left(coalesce(p_label, ''), 40), p_players, p_turn, p_state, left(p_summary, 200), me, me)
  returning * into g;
  return jg_async_json(g, true);
end $$;

-- ---------------------------------------------------------------- making a move
-- p_version: the version you made your move from (if someone moved in the meantime you get 'stale' and should reload).
-- p_turn: whose move it is next. p_done: the game is over (p_winners: who won).
-- p_resign: you're giving up, which you can do even when it isn't your move.
create or replace function public.jg_async_move(p_id uuid, p_version int, p_state jsonb, p_turn uuid, p_summary text default null,
  p_done boolean default false, p_winners uuid[] default null, p_resign boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  g jg_async_games;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into g from jg_async_games where id = p_id for update;
  if not found or not (me = any (g.players)) then raise exception 'Game not found.'; end if;
  if g.status <> 'active' then raise exception 'The game is over.'; end if;
  if g.version <> p_version then raise exception 'stale: someone moved first'; end if;
  if not p_resign and g.turn is distinct from me then raise exception 'It isn''t your move.'; end if;
  if not p_done and (p_turn is null or not (p_turn = any (g.players))) then raise exception 'Whose move is next?'; end if;
  if pg_column_size(p_state) > 300000 then raise exception 'The game is too big to save.'; end if;
  update jg_async_games set
    state = p_state, version = version + 1, summary = left(p_summary, 200), last_mover = me, updated_at = now(),
    status = case when p_done then 'done' else 'active' end,
    turn = case when p_done then null else p_turn end,
    winners = case when p_done then (select array_agg(x) from unnest(coalesce(p_winners, '{}')) x where x = any (g.players)) else null end
  where id = p_id
  returning * into g;
  return jg_async_json(g, true);
end $$;

-- Take a finished game (or one you gave up) off your list.
create or replace function public.jg_async_hide(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update jg_async_games set hidden = array_append(hidden, auth.uid())
  where id = p_id and auth.uid() = any (players) and not (auth.uid() = any (hidden));
end $$;

-- ---------------------------------------------------------------- reading
create or replace function public.jg_async_get(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jg_async_json(g, true) from jg_async_games g where g.id = p_id and auth.uid() = any (g.players);
$$;

-- Your games: the ones waiting on you first, then the ones waiting on others, then finished ones (last 30 days).
-- p_game: just one game's (then each comes with its state), or null for every game (the home page's list).
create or replace function public.jg_async_list(p_game text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jg_async_json(g, p_game is not null)
    order by (g.status = 'active' and g.turn = auth.uid()) desc, (g.status = 'active') desc, g.updated_at desc), '[]'::jsonb)
  from jg_async_games g
  where auth.uid() = any (g.players) and not (auth.uid() = any (g.hidden))
    and (p_game is null or g.game = p_game)
    and (g.status = 'active' or g.updated_at > now() - interval '30 days');
$$;

-- How many games are waiting on you (for the app's badge).
create or replace function public.jg_async_count()
returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from jg_async_games where status = 'active' and turn = auth.uid() and not (auth.uid() = any (hidden));
$$;

-- People to start a game with: your friends (stats/supabase/friends.sql), [{ id, name }] by name.
-- (Before friends.sql has been run, nobody: accounts aren't listed to everyone.)
create or replace function public.jg_async_people()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if to_regclass('public.jg_friends') is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by lower(p.name)), '[]'::jsonb)
    from jg_friends f join pinochle_players p on p.id = case when f.a = auth.uid() then f.b else f.a end
    where f.status = 'friends' and (f.a = auth.uid() or f.b = auth.uid()));
end;
$$;

-- ---------------------------------------------------------------- push notifications
-- One row per phone, tablet or computer that turned on 🔔 notifications.
create table if not exists public.jg_push_subs (
  endpoint text primary key,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  last_sent timestamptz
);
create index if not exists jg_push_subs_player on public.jg_push_subs (player_id);
alter table public.jg_push_subs enable row level security;   -- no policies: only the functions and the sender read it

-- The notification sender's keys (made by the Edge Function the first time it runs). Only the sender reads them.
create table if not exists public.jg_push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.jg_push_keys enable row level security;   -- no policies

-- p_sub: the browser's subscription as JSON ({ endpoint, keys: { p256dh, auth } }).
create or replace function public.jg_push_subscribe(p_sub jsonb, p_device text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  ep text := p_sub ->> 'endpoint';
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if ep is null or ep !~ '^https://' or length(ep) > 1000 then raise exception 'Bad subscription.'; end if;
  if coalesce(p_sub #>> '{keys,p256dh}', '') = '' or coalesce(p_sub #>> '{keys,auth}', '') = '' then raise exception 'Bad subscription.'; end if;
  insert into jg_push_subs (endpoint, player_id, p256dh, auth, device)
  values (ep, me, p_sub #>> '{keys,p256dh}', p_sub #>> '{keys,auth}', left(p_device, 120))
  on conflict (endpoint) do update set player_id = me, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, created_at = now();
  -- keep each account's 10 newest devices
  delete from jg_push_subs where player_id = me and endpoint in (
    select endpoint from jg_push_subs where player_id = me order by created_at desc offset 10);
end $$;

create or replace function public.jg_push_unsubscribe(p_endpoint text)
returns void
language sql security definer set search_path = public as $$
  delete from jg_push_subs where endpoint = p_endpoint and player_id = auth.uid();
$$;

-- Is this device's subscription saved for the signed-in account?
create or replace function public.jg_push_check(p_endpoint text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jg_push_subs where endpoint = p_endpoint and player_id = auth.uid());
$$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.jg_async_json(public.jg_async_games, boolean) from public, anon, authenticated;
revoke all on function public.jg_async_create(text, text, uuid[], uuid, jsonb, text) from public, anon;
revoke all on function public.jg_async_move(uuid, int, jsonb, uuid, text, boolean, uuid[], boolean) from public, anon;
revoke all on function public.jg_async_hide(uuid) from public, anon;
revoke all on function public.jg_async_get(uuid) from public, anon;
revoke all on function public.jg_async_list(text) from public, anon;
revoke all on function public.jg_async_count() from public, anon;
revoke all on function public.jg_async_people() from public, anon;
revoke all on function public.jg_push_subscribe(jsonb, text) from public, anon;
revoke all on function public.jg_push_unsubscribe(text) from public, anon;
revoke all on function public.jg_push_check(text) from public, anon;
grant execute on function public.jg_async_create(text, text, uuid[], uuid, jsonb, text) to authenticated;
grant execute on function public.jg_async_move(uuid, int, jsonb, uuid, text, boolean, uuid[], boolean) to authenticated;
grant execute on function public.jg_async_hide(uuid) to authenticated;
grant execute on function public.jg_async_get(uuid) to authenticated;
grant execute on function public.jg_async_list(text) to authenticated;
grant execute on function public.jg_async_count() to authenticated;
grant execute on function public.jg_async_people() to authenticated;
grant execute on function public.jg_push_subscribe(jsonb, text) to authenticated;
grant execute on function public.jg_push_unsubscribe(text) to authenticated;
grant execute on function public.jg_push_check(text) to authenticated;

-- The notification sender (supabase/functions/jg-push) reads and updates these with the service role key. This project
-- doesn't give the service role table rights by default, so give them here.
grant select on public.pinochle_players to service_role;
grant select, update on public.jg_async_games to service_role;
grant select, insert, update, delete on public.jg_push_subs to service_role;
grant select, insert on public.jg_push_keys to service_role;
