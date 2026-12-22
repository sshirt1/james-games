-- James Games: 🔑 which game is using which room code, so the home page's "Join with a code" can find the game, and two
-- games never have the same code at the same time (pinochle/js/roomlist.js).
--
-- Run game_nights.sql first, then this whole file once in Supabase (SQL Editor → New query → paste → Run). It is safe
-- to run again.
--
-- Nothing about the players is kept: the code, the game, a made-up device number and when the room was last open.
-- The device with the room says so every 3 minutes; a code that has been quiet for 8 minutes is free again.

create table if not exists public.jg_rooms (
  code text primary key check (code ~ '^[A-Z0-9]{5}$'),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),   -- the game's folder
  owner text not null check (owner ~ '^[a-z0-9]{8,32}$'),  -- the device that has it open, so only that one can free it
  seen timestamptz not null default now()
);
create index if not exists jg_rooms_seen on public.jg_rooms (seen);
alter table public.jg_rooms enable row level security;     -- no policies: only the functions below
revoke all on public.jg_rooms from anon, authenticated;

-- 📅 The game whose game night has this code around now (from 3 hours before it starts to 4 hours after).
create or replace function public.jg_room_night(p_code text)
returns text
language sql stable security definer set search_path = public as $$
  select game from jg_game_nights
  where code = p_code and not cancelled and starts_at between now() - interval '4 hours' and now() + interval '3 hours'
  order by abs(extract(epoch from starts_at - now())) limit 1;
$$;
revoke all on function public.jg_room_night(text) from public, anon, authenticated;

-- A device is opening a room, or still has it open. False: another game is using the code (or a game night will be).
create or replace function public.jg_room_claim(p_code text, p_game text, p_owner text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare night text;
begin
  if coalesce(p_code, '') !~ '^[A-Z0-9]{5}$' or coalesce(p_game, '') !~ '^[a-z0-9-]{1,32}$' or coalesce(p_owner, '') !~ '^[a-z0-9]{8,32}$' then
    raise exception 'bad_room';
  end if;
  delete from jg_rooms where seen < now() - interval '8 minutes';
  night := jg_room_night(p_code);
  if night is not null and night <> p_game then return false; end if;
  -- the same game (its own rooms settle who hosts), the same device, or a game night claiming its code: it's theirs
  insert into jg_rooms as r (code, game, owner) values (p_code, p_game, p_owner)
  on conflict (code) do update set game = excluded.game, owner = excluded.owner, seen = now()
    where r.game = excluded.game or r.owner = excluded.owner or night = excluded.game;
  return found;
end $$;
grant execute on function public.jg_room_claim(text, text, text) to anon, authenticated;

-- The room is closed.
create or replace function public.jg_room_free(p_code text, p_game text, p_owner text)
returns void
language sql security definer set search_path = public as $$
  delete from jg_rooms where code = p_code and game = p_game and owner = p_owner;
$$;
grant execute on function public.jg_room_free(text, text, text) to anon, authenticated;

-- Which game is this code for? { game } (null when nobody is using it).
create or replace function public.jg_room_find(p_code text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('game', coalesce(
    (select game from jg_rooms where code = upper(p_code) and seen > now() - interval '8 minutes'),
    jg_room_night(upper(p_code))));
$$;
grant execute on function public.jg_room_find(text) to anon, authenticated;
