-- Doodle Telephone: 📚 finished games' drawings, kept 30 days for the signed-in players who were in them
-- (doodle-telephone/albums.js, 👤 Profile → My recent games).
--
-- Run doodle_telephone.sql first, then this whole file once in Supabase (SQL Editor → New query → paste → Run).
-- Safe to run again.
--
-- One copy per game, however many people played. Only signed-in players of that game can open it, unless one of them makes
-- a 🔗 share link (doodle_album_share): then anyone with that link can look at it, without signing in. Everything is deleted
-- after 30 days, and all albums together never take more than 100 MB (the free plan has 500 MB): past that, the oldest go.

create table if not exists public.doodle_telephone_albums (
  game_id text primary key references public.doodle_telephone_games (id) on delete cascade,
  data text not null check (octet_length(data) between 20 and 3000000),
  saved_by uuid references public.pinochle_players (id) on delete set null,
  saved_at timestamptz not null default now()
);
alter table public.doodle_telephone_albums alter column data set compression lz4;
-- the secret in the game's share link: null until a player asks for a link
alter table public.doodle_telephone_albums add column if not exists share_key text unique check (share_key ~ '^[0-9a-f]{32}$');
create index if not exists doodle_telephone_albums_saved on public.doodle_telephone_albums (saved_at);
alter table public.doodle_telephone_albums enable row level security;   -- no policies: only the functions below
revoke all on public.doodle_telephone_albums from anon, authenticated;

create or replace function public.doodle_albums_tidy()
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from doodle_telephone_albums where saved_at < now() - interval '30 days';
  delete from doodle_telephone_albums where game_id in (
    select game_id from (select game_id, sum(pg_column_size(data)) over (order by saved_at desc, game_id) as total from doodle_telephone_albums) x
    where total > 100 * 1024 * 1024);
end $$;
revoke all on function public.doodle_albums_tidy() from public, anon, authenticated;

-- p_data null: just ask. Returns 'have' (it's saved), 'need' (send it), or 'wait' (the game's result isn't in yet).
create or replace function public.doodle_album_save(p_game text, p_data text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from doodle_telephone_game_players where game_id = p_game and player_id = me) then
    if exists (select 1 from doodle_telephone_games where id = p_game) then raise exception 'You were not in that game.'; end if;
    return 'wait';
  end if;
  if exists (select 1 from doodle_telephone_albums where game_id = p_game) then return 'have'; end if;
  if exists (select 1 from doodle_telephone_games where id = p_game and ended_at < now() - interval '1 day') then raise exception 'Too late.'; end if;
  if p_data is null then return 'need'; end if;
  if (select count(*) from doodle_telephone_albums where saved_by = me and saved_at > now() - interval '1 day') >= 20 then raise exception 'Too many today.'; end if;
  perform p_data::jsonb;   -- must be proper JSON
  insert into doodle_telephone_albums (game_id, data, saved_by) values (p_game, p_data, me) on conflict do nothing;
  perform doodle_albums_tidy();
  return 'have';
end $$;
revoke all on function public.doodle_album_save(text, text) from public, anon;
grant execute on function public.doodle_album_save(text, text) to authenticated;

-- My games that still have their drawings, newest first: [{ id, at, names }].
create or replace function public.doodle_albums()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'at', g.ended_at,
      'names', (select jsonb_agg(q.name order by q.seat) from doodle_telephone_game_players q where q.game_id = g.id)) order by g.ended_at desc), '[]'::jsonb)
  from doodle_telephone_albums a join doodle_telephone_games g on g.id = a.game_id
  where a.saved_at > now() - interval '30 days'
    and exists (select 1 from doodle_telephone_game_players me where me.game_id = g.id and me.player_id = auth.uid());
$$;
revoke all on function public.doodle_albums() from public, anon;
grant execute on function public.doodle_albums() to authenticated;

-- One of my games: { data, at }, or null.
create or replace function public.doodle_album(p_game text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('data', a.data, 'at', g.ended_at)
  from doodle_telephone_albums a join doodle_telephone_games g on g.id = a.game_id
  where a.game_id = p_game and a.saved_at > now() - interval '30 days'
    and exists (select 1 from doodle_telephone_game_players me where me.game_id = p_game and me.player_id = auth.uid());
$$;
revoke all on function public.doodle_album(text) from public, anon;
grant execute on function public.doodle_album(text) to authenticated;

-- 🔗 The share link's secret for a game I was in (made the first time someone asks, the same one after that).
-- null: that game's drawings aren't saved online.
create or replace function public.doodle_album_share(p_game text)
returns text
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from doodle_telephone_game_players where game_id = p_game and player_id = auth.uid()) then return null; end if;
  update doodle_telephone_albums set share_key = coalesce(share_key, replace(gen_random_uuid()::text, '-', ''))
    where game_id = p_game and saved_at > now() - interval '30 days' returning share_key into k;
  return k;
end $$;
revoke all on function public.doodle_album_share(text) from public, anon;
grant execute on function public.doodle_album_share(text) to authenticated;

-- The game behind a share link, for anyone who has it: { data, at }, or null. Players are names only, no account ids.
create or replace function public.doodle_album_shared(p_key text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('at', g.ended_at, 'data', (a.data::jsonb || jsonb_build_object('players',
      (select coalesce(jsonb_agg(jsonb_build_object('name', p.x -> 'name') order by p.i), '[]'::jsonb)
        from jsonb_array_elements(a.data::jsonb -> 'players') with ordinality as p(x, i))))::text)
  from doodle_telephone_albums a join doodle_telephone_games g on g.id = a.game_id
  where a.share_key = p_key and a.saved_at > now() - interval '30 days';
$$;
revoke all on function public.doodle_album_shared(text) from public;
grant execute on function public.doodle_album_shared(text) to anon, authenticated;

-- Every night, so old drawings are really gone after 30 days even when nobody plays.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('doodle-albums-tidy', '17 9 * * *', 'select public.doodle_albums_tidy()');
  end if;
end $$;
